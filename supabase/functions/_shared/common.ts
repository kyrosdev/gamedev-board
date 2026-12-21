// Shared helpers for the Edge Functions.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.1'
import { corsHeaders } from 'npm:@supabase/supabase-js@2.120.1/cors'

/** Must match LOGIN_EMAIL_DOMAIN in src/lib/auth.ts. */
export const LOGIN_EMAIL_DOMAIN = 'users.kyrosdev.github.io'
export const USERNAME_RE = /^[a-z0-9_.]{3,24}$/
export const DISCORD_ID_RE = /^[0-9]{5,25}$/

export function loginEmail(username: string): string {
  return `${username}@${LOGIN_EMAIL_DOMAIN}`
}

/** Admin client with the project's secret key (bypasses RLS). Server only. */
export function adminClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL')
  let key: string | undefined
  try {
    key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default
  } catch {
    key = undefined
  }
  key ??= Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('Missing SUPABASE_URL or secret key')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

export function fail(status: number, error: string): Response {
  return json({ error }, status)
}

export function preflight(req: Request): Response | null {
  return req.method === 'OPTIONS' ? new Response('ok', { headers: corsHeaders }) : null
}
