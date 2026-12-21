// Site admin operations on user accounts. Needs the secret key, so it runs
// here and never in the browser.
//
// POST { action, ...params }
//   bootstrap      { username, display_name, password }        (no session; only while no admin exists)
//   create         { username, display_name, password, discord_id? }
//   update         { user_id, display_name?, username?, discord_id? }
//   reset_password { user_id, password }
//   set_disabled   { user_id, disabled }
//   set_admin      { user_id, is_admin }
//   delete         { user_id }
// Every action except bootstrap requires the caller to be a site admin.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.1'
import { DISCORD_ID_RE, USERNAME_RE, adminClient, fail, json, loginEmail, preflight } from '../_shared/common.ts'

// Supabase bans take a duration; ~100 years means "until an admin re-enables".
const BAN_FOREVER = '876000h'

type Body = Record<string, unknown>

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

function str(body: Body, key: string): string | undefined {
  const v = body[key]
  return typeof v === 'string' ? v : undefined
}

function parseUsername(raw: string | undefined): string {
  const u = (raw ?? '').trim().toLowerCase()
  if (!USERNAME_RE.test(u)) {
    throw new HttpError(400, 'Nome de usuário inválido: use 3 a 24 caracteres entre a-z, 0-9, _ e ponto.')
  }
  return u
}

function parseDisplayName(raw: string | undefined): string {
  const d = (raw ?? '').trim()
  if (d.length < 1 || d.length > 60) throw new HttpError(400, 'O nome precisa ter de 1 a 60 caracteres.')
  return d
}

// Supabase Auth's own minimum (Authentication > Policies) is 6 by default.
const MIN_PASSWORD = 6

function parsePassword(raw: string | undefined): string {
  if (!raw || raw.length < MIN_PASSWORD) {
    throw new HttpError(400, `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`)
  }
  return raw
}

function parseDiscordId(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null
  const v = String(raw).trim()
  if (!DISCORD_ID_RE.test(v)) throw new HttpError(400, 'ID do Discord inválido (só números).')
  return v
}

function parseUserId(body: Body): string {
  const id = str(body, 'user_id')
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new HttpError(400, 'Usuário inválido.')
  }
  return id
}

async function assertUsernameFree(admin: SupabaseClient, username: string, exceptId?: string) {
  const { data, error } = await admin.from('profiles').select('id').eq('username', username).maybeSingle()
  if (error) throw error
  if (data && data.id !== exceptId) throw new HttpError(409, 'Esse nome de usuário já existe.')
}

async function assertDiscordFree(admin: SupabaseClient, discordId: string | null, exceptId?: string) {
  if (!discordId) return
  const { data, error } = await admin.from('profiles').select('id').eq('discord_id', discordId).maybeSingle()
  if (error) throw error
  if (data && data.id !== exceptId) throw new HttpError(409, 'Esse Discord já está vinculado a outra conta.')
}

async function createAccount(admin: SupabaseClient, body: Body): Promise<string> {
  const username = parseUsername(str(body, 'username'))
  const displayName = parseDisplayName(str(body, 'display_name'))
  const password = parsePassword(str(body, 'password'))
  const discordId = parseDiscordId(body.discord_id)
  await assertUsernameFree(admin, username)
  await assertDiscordFree(admin, discordId)

  const { data, error } = await admin.auth.admin.createUser({
    email: loginEmail(username),
    password,
    email_confirm: true,
    user_metadata: { username, display_name: displayName },
  })
  if (error || !data.user) throw new HttpError(400, error?.message ?? 'Não foi possível criar o usuário.')

  if (discordId) {
    const { error: e2 } = await admin.from('profiles').update({ discord_id: discordId }).eq('id', data.user.id)
    if (e2) {
      await admin.auth.admin.deleteUser(data.user.id)
      throw e2
    }
  }
  return data.user.id
}

/** Throws 409 when `userId` is the last active site admin. */
async function assertNotLastAdmin(admin: SupabaseClient, userId: string) {
  const { data, error } = await admin.from('profiles').select('id').eq('is_admin', true).eq('disabled', false)
  if (error) throw error
  const others = (data ?? []).filter((p) => p.id !== userId)
  const isAdmin = (data ?? []).some((p) => p.id === userId)
  if (isAdmin && others.length === 0) throw new HttpError(409, 'O site precisa de pelo menos um administrador ativo.')
}

async function requireSiteAdmin(admin: SupabaseClient, req: Request): Promise<string> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token || token.startsWith('sb_')) throw new HttpError(401, 'Faça login para continuar.')
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, 'Sessão inválida. Entre de novo.')
  const { data: profile, error: e2 } = await admin
    .from('profiles')
    .select('is_admin, disabled')
    .eq('id', data.user.id)
    .maybeSingle()
  if (e2) throw e2
  if (!profile?.is_admin || profile.disabled) throw new HttpError(403, 'Só administradores podem fazer isso.')
  return data.user.id
}

async function handle(admin: SupabaseClient, req: Request, body: Body): Promise<Response> {
  const action = str(body, 'action')

  if (action === 'bootstrap') {
    // Open only while the one-way setup latch is unset and no account exists.
    const { data: open, error } = await admin.rpc('needs_setup')
    if (error) throw error
    if (open !== true) throw new HttpError(403, 'A configuração inicial já foi feita.')
    const userId = await createAccount(admin, body)
    // Serialized in the database (advisory lock + latch): only one bootstrap
    // can ever win; a losing account is removed again.
    const { data: promoted, error: e2 } = await admin.rpc('promote_first_admin', { p_user: userId })
    if (e2 || promoted !== true) {
      await admin.auth.admin.deleteUser(userId)
      throw new HttpError(403, 'A configuração inicial já foi feita.')
    }
    return json({ user_id: userId })
  }

  const callerId = await requireSiteAdmin(admin, req)

  switch (action) {
    case 'create': {
      const userId = await createAccount(admin, body)
      return json({ user_id: userId })
    }

    case 'update': {
      const userId = parseUserId(body)
      const patch: Record<string, unknown> = {}
      if (body.display_name !== undefined) patch.display_name = parseDisplayName(str(body, 'display_name'))
      if (body.discord_id !== undefined) {
        const discordId = parseDiscordId(body.discord_id)
        await assertDiscordFree(admin, discordId, userId)
        patch.discord_id = discordId
      }
      const newUsername = body.username !== undefined ? parseUsername(str(body, 'username')) : undefined
      if (newUsername) await assertUsernameFree(admin, newUsername, userId)

      const { data: before, error: e0 } = await admin.from('profiles').select('username').eq('id', userId).maybeSingle()
      if (e0) throw e0
      if (!before) throw new HttpError(404, 'Usuário não encontrado.')
      const usernameChanges = !!newUsername && newUsername !== before.username
      if (usernameChanges) patch.username = newUsername

      // Profile first: the database only accepts an auth email that matches
      // profiles.username. Then the auth email; undo the profile on failure.
      if (Object.keys(patch).length) {
        const { error } = await admin.from('profiles').update(patch).eq('id', userId)
        if (error) throw error
      }
      if (usernameChanges) {
        const { error } = await admin.auth.admin.updateUserById(userId, {
          email: loginEmail(newUsername!),
          email_confirm: true,
          user_metadata: { username: newUsername },
        })
        if (error) {
          await admin.from('profiles').update({ username: before.username }).eq('id', userId)
          throw new HttpError(400, 'Não foi possível trocar o usuário de login. Nada foi alterado.')
        }
      }
      return json({ ok: true })
    }

    case 'reset_password': {
      const userId = parseUserId(body)
      const password = parsePassword(str(body, 'password'))
      const { error } = await admin.auth.admin.updateUserById(userId, { password })
      if (error) throw new HttpError(400, error.message)
      return json({ ok: true })
    }

    case 'set_disabled': {
      const userId = parseUserId(body)
      const disabled = body.disabled === true
      if (userId === callerId) throw new HttpError(400, 'Você não pode desativar a própria conta.')
      if (disabled) await assertNotLastAdmin(admin, userId)
      // Profile flag first: it cuts data access at once (RLS checks it).
      const { error: e1 } = await admin.from('profiles').update({ disabled }).eq('id', userId)
      if (e1) throw e1
      const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: disabled ? BAN_FOREVER : 'none' })
      if (error) {
        await admin.from('profiles').update({ disabled: !disabled }).eq('id', userId)
        throw new HttpError(400, error.message)
      }
      if (disabled) {
        // End open sessions so refresh tokens stop working now (best effort;
        // the ban and the RLS checks apply either way).
        const { data: revoked } = await admin.rpc('revoke_user_sessions', { p_user: userId })
        if (revoked !== true) console.warn('revoke_user_sessions did not run for', userId)
      }
      return json({ ok: true })
    }

    case 'set_admin': {
      const userId = parseUserId(body)
      const isAdmin = body.is_admin === true
      if (userId === callerId && !isAdmin) throw new HttpError(400, 'Você não pode remover o seu próprio acesso de admin.')
      if (!isAdmin) await assertNotLastAdmin(admin, userId)
      const { error } = await admin.from('profiles').update({ is_admin: isAdmin }).eq('id', userId)
      if (error) throw error
      return json({ ok: true })
    }

    case 'delete': {
      const userId = parseUserId(body)
      if (userId === callerId) throw new HttpError(400, 'Você não pode excluir a própria conta.')
      await assertNotLastAdmin(admin, userId)
      // Auth refuses to delete a user who owns Storage objects: keep the
      // files (they belong to cards) and drop the ownership first.
      const { error: e1 } = await admin.rpc('release_storage_objects', { p_user: userId })
      if (e1) throw e1
      const { error } = await admin.auth.admin.deleteUser(userId)
      if (error) throw new HttpError(400, error.message)
      return json({ ok: true })
    }

    default:
      throw new HttpError(400, 'Ação desconhecida.')
  }
}

Deno.serve(async (req) => {
  const pre = preflight(req)
  if (pre) return pre
  if (req.method !== 'POST') return fail(405, 'Método não permitido.')

  let body: Body
  try {
    body = await req.json()
  } catch {
    return fail(400, 'Requisição inválida.')
  }

  try {
    return await handle(adminClient(), req, body)
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.message)
    console.error(e)
    const pg = e as { code?: string; message?: string }
    if (pg.code === '23505') return fail(409, 'Esse valor já está em uso.')
    // Guards raised by the database (e.g. last admin) carry a pt-BR message.
    if (pg.code === '42501' && pg.message) return fail(409, pg.message)
    return fail(500, 'Erro interno. Tente de novo.')
  }
})
