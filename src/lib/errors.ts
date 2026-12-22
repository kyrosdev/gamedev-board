import { toast } from 'sonner'
import { tr } from '../i18n'
import { pt } from '../i18n/pt'

type ServerKey = keyof typeof pt.errors.server

// The server sends pt-BR messages: map them back to a key, then answer in the current language.
const SERVER_KEYS = new Map<string, ServerKey>(
  (Object.keys(pt.errors.server) as ServerKey[]).map((k) => [pt.errors.server[k], k]),
)

/** Turns Supabase, network and JS errors into a short message in the current language. */
export function errorMessage(err: unknown): string {
  const t = tr().errors
  if (!err) return t.generic
  const e = err as { message?: string; code?: string; status?: number }
  const msg = (e.message ?? String(err)).trim()
  const key = SERVER_KEYS.get(msg)
  if (key) return t.server[key]
  // "Bloqueado por" rules raise a bare code (private.card_blockers_check).
  const blockerErrors = tr().blockers.errors
  if (Object.hasOwn(blockerErrors, msg)) return blockerErrors[msg as keyof typeof blockerErrors]
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(msg)) return t.offline
  if (e.code === '42501' && /row-level security/i.test(msg)) return t.forbidden
  if (e.code === '23505') return t.duplicate
  if (/invalid login credentials/i.test(msg)) return t.badLogin
  if (/password should be at least/i.test(msg)) return t.passwordShort
  if (/should be different from the old password/i.test(msg)) return t.passwordSame
  if (/banned/i.test(msg)) return t.banned
  if (/rate limit|too many requests/i.test(msg)) return t.rateLimit
  if (/exceeded the maximum allowed size|payload too large/i.test(msg)) return t.fileTooBig
  // No mapping: keep the raw text (still the most useful hint), or a generic message when empty.
  return msg || t.generic
}

export function toastError(err: unknown): void {
  toast.error(errorMessage(err))
}
