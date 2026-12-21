import { FunctionsHttpError } from '@supabase/supabase-js'
import { sb } from './supabase'

/**
 * Supabase Auth needs an email, so each username maps to a synthetic address
 * that is never mailed. Must match LOGIN_EMAIL_DOMAIN in
 * supabase/functions/_shared/common.ts.
 */
export const LOGIN_EMAIL_DOMAIN = 'users.kyrosdev.github.io'
export const USERNAME_RE = /^[a-z0-9_.]{3,24}$/

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase()
}

export async function signInWithUsername(username: string, password: string): Promise<void> {
  const u = normalizeUsername(username)
  if (!USERNAME_RE.test(u)) throw new Error('Usuário ou senha incorretos.')
  const { error } = await sb().auth.signInWithPassword({ email: `${u}@${LOGIN_EMAIL_DOMAIN}`, password })
  if (error) {
    if (/invalid login credentials/i.test(error.message)) throw new Error('Usuário ou senha incorretos.')
    if (/banned/i.test(error.message)) throw new Error('Esta conta está desativada.')
    throw error
  }
}

/** Calls an Edge Function and surfaces its { error } message on failure. */
export async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb().functions.invoke(name, { body })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = await (error.context as Response).json().catch(() => null)
      throw new Error(payload?.error ?? 'Erro no servidor.')
    }
    throw new Error('Não foi possível falar com o servidor.')
  }
  return data as T
}

// Discord login ------------------------------------------------------------

const DISCORD_STATE_KEY = 'discord-oauth-state'

export const discordClientId = (import.meta.env.VITE_DISCORD_CLIENT_ID as string | undefined) || null

/** The site root, which is also the Discord redirect URI. */
export function siteRootUrl(): string {
  return window.location.origin + import.meta.env.BASE_URL
}

export function startDiscordLogin(): void {
  if (!discordClientId) return
  const state = crypto.randomUUID()
  sessionStorage.setItem(DISCORD_STATE_KEY, state)
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: discordClientId,
    scope: 'identify',
    state,
    redirect_uri: siteRootUrl(),
  })
  window.location.assign(`https://discord.com/oauth2/authorize?${params}`)
}

/**
 * If the page was opened by Discord's redirect (?code=&state=), finishes the
 * login. Returns null when there is nothing to do, otherwise an error message
 * or '' on success. Always cleans the query string.
 */
export async function completeDiscordLoginFromUrl(): Promise<string | null> {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('code')
  const state = params.get('state')
  const oauthError = params.get('error')
  if (!code && !oauthError) return null

  const expected = sessionStorage.getItem(DISCORD_STATE_KEY)
  sessionStorage.removeItem(DISCORD_STATE_KEY)
  window.history.replaceState(null, '', window.location.pathname + window.location.hash)

  if (oauthError) return oauthError === 'access_denied' ? 'Login com Discord cancelado.' : 'O Discord recusou o login.'
  if (!state || state !== expected) return 'Login com Discord expirou. Tente de novo.'

  try {
    const { token_hash } = await callFunction<{ token_hash: string }>('discord-login', {
      code,
      redirect_uri: siteRootUrl(),
    })
    const { error } = await sb().auth.verifyOtp({ token_hash, type: 'email' })
    if (error) return 'Não foi possível entrar. Tente de novo.'
    return ''
  } catch (e) {
    return e instanceof Error ? e.message : 'Não foi possível entrar com o Discord.'
  }
}
