import { createClient } from '@supabase/supabase-js'
import { config, configProblem, log } from './config.mjs'
import { UserError, errorText, isAuthError } from './errors.mjs'

// Must match LOGIN_EMAIL_DOMAIN in src/lib/auth.ts.
const LOGIN_EMAIL_DOMAIN = 'users.kyrosdev.github.io'
const USERNAME_RE = /^[a-z0-9_.]{3,24}$/

let state = null
let pending = null

/** Throws the Supabase error, otherwise returns data. */
export function unwrap(res) {
  if (res.error) throw res.error
  return res.data
}

async function login() {
  const problem = configProblem()
  if (problem) throw new UserError(problem)
  if (!USERNAME_RE.test(config.username)) throw new UserError(`GAMEDEV_USERNAME "${config.username}" is not a valid site username.`)
  // Publishable key + password login: every request goes through RLS as this user.
  const sb = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false },
  })
  const { data, error } = await sb.auth.signInWithPassword({
    email: `${config.username}@${LOGIN_EMAIL_DOMAIN}`,
    password: config.password,
  })
  if (error) throw new UserError(`Login as "${config.username}" failed: ${errorText(error)}`)
  const userId = data.user?.id
  if (!userId) throw new UserError('Login returned no user.')
  const profile = (unwrap(await sb.rpc('my_profile')) ?? [])[0] ?? null
  if (!profile) throw new UserError(`The account "${config.username}" has no active profile on the site.`)
  if (profile.disabled) throw new UserError(`The account "${config.username}" is disabled in the site admin panel.`)
  const workspaces = await fetchWorkspaces(sb, userId)
  if (!workspaces.length) {
    throw new UserError(
      `The account "${config.username}" is not a member of any workspace. Ask a workspace owner or admin to add it (Workspace > Members).`,
    )
  }
  log(`signed in as ${config.username} (${workspaces.length} workspace(s))`)
  return { sb, userId, profile }
}

async function fetchWorkspaces(sb, userId) {
  const rows = unwrap(await sb.from('workspace_members').select('role, workspaces(*)').eq('user_id', userId))
  return rows
    .filter((r) => r.workspaces)
    .map((r) => ({ ...r.workspaces, role: r.role }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}

/** The signed-in session, logging in on first use. */
export async function session() {
  if (state) return state
  pending ??= login()
    .then((s) => (state = s))
    .finally(() => (pending = null))
  return pending
}

/** My workspaces with my role, sorted by name. */
export async function myWorkspaces() {
  const { sb, userId } = await session()
  return fetchWorkspaces(sb, userId)
}

/**
 * The session, signing in again when supabase-js dropped it (refresh token
 * revoked or expired). Without a session supabase-js quietly sends the
 * publishable key as anon, and every call would fail as "permission denied".
 */
async function liveSession() {
  if (state) {
    const { data } = await state.sb.auth.getSession()
    if (data?.session?.user?.id !== state.userId) {
      log('session lost, signing in again')
      await state.sb.auth.stopAutoRefresh().catch(() => {})
      state = null
    }
  }
  return session()
}

/** Runs `fn`, logging in again once when the session went bad. */
export async function withSession(fn) {
  try {
    return await fn(await liveSession())
  } catch (err) {
    if (!isAuthError(err) || !state) throw err
    log('session expired, signing in again')
    state = null
    return fn(await session())
  }
}
