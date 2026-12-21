import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

// Treat missing values, the .env.example placeholders and malformed URLs as
// "not configured" so the app can show a clear screen instead of crashing.
function isConfigured(): boolean {
  if (!url || !key) return false
  if (url.includes('your-project-ref') || key.includes('your-key')) return false
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'
  } catch {
    return false
  }
}

export const supabaseConfigured = isConfigured()

const client: SupabaseClient | null = supabaseConfigured ? createClient(url!, key!) : null

/** The Supabase client. Only call after checking `supabaseConfigured`. */
export function sb(): SupabaseClient {
  if (!client) throw new Error('Supabase não configurado.')
  return client
}

type Result = { data: unknown; error: unknown }
/** The data type of the success branch of a Supabase result union. */
type OkData<R extends Result> = [Extract<R, { error: null }>] extends [never] ? R['data'] : Extract<R, { error: null }>['data']

/** Throws the Supabase error, otherwise returns data. */
export function unwrap<R extends Result>(res: R): OkData<R> {
  if (res.error) throw res.error
  return res.data as OkData<R>
}
