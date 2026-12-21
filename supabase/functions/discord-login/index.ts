// Custom "Entrar com Discord": exchanges a Discord OAuth2 code, finds the
// account linked to that Discord user ID (profiles.discord_id, set by a site
// admin) and returns a one-time magic link token hash. The browser turns it
// into a session with supabase.auth.verifyOtp({ token_hash, type: 'email' }).
//
// POST { code, redirect_uri }
// Secrets: DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET
// Optional: DISCORD_REDIRECT_URIS, comma-separated allowlist of redirect URIs
// (defaults to the dev server and the GitHub Pages site below).
import { adminClient, fail, json, preflight } from '../_shared/common.ts'

const DISCORD_API = 'https://discord.com/api/v10'
const NOT_LINKED = 'Discord não vinculado a nenhuma conta.'
const DEFAULT_REDIRECTS = ['http://localhost:5173/gamedev-board/', 'https://kyrosdev.github.io/gamedev-board/']

function allowedRedirects(): string[] {
  const raw = Deno.env.get('DISCORD_REDIRECT_URIS')
  const list = raw ? raw.split(',').map((s) => s.trim()).filter(Boolean) : []
  return list.length ? list : DEFAULT_REDIRECTS
}

Deno.serve(async (req) => {
  const pre = preflight(req)
  if (pre) return pre
  if (req.method !== 'POST') return fail(405, 'Método não permitido.')

  const clientId = Deno.env.get('DISCORD_CLIENT_ID')
  const clientSecret = Deno.env.get('DISCORD_CLIENT_SECRET')
  if (!clientId || !clientSecret) return fail(500, 'Login com Discord não configurado no servidor.')

  let code: unknown
  let redirectUri: unknown
  try {
    ;({ code, redirect_uri: redirectUri } = await req.json())
  } catch {
    return fail(400, 'Requisição inválida.')
  }
  if (typeof code !== 'string' || !code || typeof redirectUri !== 'string' || !redirectUri) {
    return fail(400, 'Requisição inválida.')
  }
  if (!allowedRedirects().includes(redirectUri)) return fail(400, 'Endereço de retorno não permitido.')

  try {
    // 1. Code -> access token (form-encoded, client credentials via Basic auth).
    const tokenRes = await fetch(`${DISCORD_API}/oauth2/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
      },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri }),
    })
    if (!tokenRes.ok) {
      console.error('discord token exchange failed', tokenRes.status, await tokenRes.text())
      return fail(400, 'Não foi possível validar o login do Discord. Tente de novo.')
    }
    const { access_token: accessToken } = await tokenRes.json()

    // 2. Who is this? (scope: identify)
    const meRes = await fetch(`${DISCORD_API}/users/@me`, { headers: { Authorization: `Bearer ${accessToken}` } })
    if (!meRes.ok) return fail(400, 'Não foi possível ler sua conta do Discord.')
    const me = await meRes.json()
    const discordId = typeof me?.id === 'string' ? me.id : null
    if (!discordId) return fail(400, 'Não foi possível ler sua conta do Discord.')

    // 3. Linked account?
    const admin = adminClient()
    const { data: profile, error } = await admin
      .from('profiles')
      .select('id, disabled')
      .eq('discord_id', discordId)
      .maybeSingle()
    if (error) throw error
    if (!profile || profile.disabled) return fail(403, NOT_LINKED)

    const { data: userData, error: e2 } = await admin.auth.admin.getUserById(profile.id)
    if (e2 || !userData.user?.email) return fail(403, NOT_LINKED)
    const bannedUntil = userData.user.banned_until ? new Date(userData.user.banned_until).getTime() : 0
    if (bannedUntil > Date.now()) return fail(403, NOT_LINKED)

    // 4. One-time sign-in token. generateLink does not send any email.
    const { data: link, error: e3 } = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email: userData.user.email,
    })
    if (e3 || !link.properties?.hashed_token) throw e3 ?? new Error('generateLink returned no token')

    return json({ token_hash: link.properties.hashed_token })
  } catch (e) {
    console.error(e)
    return fail(500, 'Erro interno. Tente de novo.')
  }
})
