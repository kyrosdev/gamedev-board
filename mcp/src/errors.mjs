// Turns Supabase, network and JS errors into a short readable message
// (same idea as src/lib/errors.ts on the site). Server messages written in
// pt-BR by the database are kept as they are: they are already readable.

/** An error whose message is meant for the model as is. */
export class UserError extends Error {}

const CODES = {
  blocker_cycle: 'Not possible: that card already waits for this one (cycle).',
  blocker_other_workspace: 'The blocker card is in another workspace.',
  blocker_limit: 'A card can wait for at most 20 cards.',
  template_not_found: 'This template no longer exists.',
  template_other_workspace: 'This template belongs to another workspace.',
  template_list_not_found: 'The list no longer exists (or it, or its board, is archived).',
}

export const FORBIDDEN = 'Permission denied: the account cannot change this (viewer role, or not a member of this workspace).'

export function errorText(err) {
  if (!err) return 'Unknown error.'
  if (err instanceof UserError) return err.message
  const msg = String(err.message ?? err).trim()
  const code = err.code
  if (Object.hasOwn(CODES, msg)) return CODES[msg]
  if (/fetch failed|failed to fetch|ECONNREFUSED|ENOTFOUND|network/i.test(msg)) return 'Cannot reach Supabase. Check GAMEDEV_SUPABASE_URL and the connection.'
  if (code === '42501' && /row-level security/i.test(msg)) return FORBIDDEN
  if (code === '42501' && /permission denied/i.test(msg)) return FORBIDDEN
  if (code === '23505') return 'That already exists.'
  if (code === '23503') return 'A referenced row no longer exists (or is not visible to this account).'
  if (code === '23514') return `Rejected by a database rule: ${msg}`
  if (code === '22P02') return `Invalid value: ${msg}`
  if (code === 'PGRST116') return 'Not found, or not visible to this account.'
  if (/invalid login credentials/i.test(msg)) return 'Login failed: wrong username or password for the board account.'
  if (/banned/i.test(msg)) return 'Login failed: this account is disabled in the site admin panel.'
  if (/rate limit|too many requests/i.test(msg)) return 'Too many requests. Wait a moment and try again.'
  return msg || 'Unknown error.'
}

/** Session problems that a fresh login fixes. */
export function isAuthError(err) {
  const msg = String(err?.message ?? '')
  return err?.code === 'PGRST301' || err?.code === 'PGRST303' || /jwt expired|invalid jwt|refresh token|not authenticated/i.test(msg)
}
