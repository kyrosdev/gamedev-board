import type { PersonRef } from '../../lib/types'

// @mentions in comments. Same rule as the database (docs/notificacoes-spec.md):
// "@" not glued to a word, then a username ([a-z0-9_.], 3 to 24 characters).
const MENTION_RE = /(^|[^a-z0-9_.@])@([a-z0-9_.]{3,24})/gi
// The token being typed right before the caret (may still be empty).
const TYPING_RE = /(^|[^a-z0-9_.@])@([a-z0-9_.]{0,24})$/i

export type MentionPart = { text: string; mention: boolean }

/** Splits a comment body into plain text and @username of known people. */
export function splitMentions(body: string, usernames: Set<string>): MentionPart[] {
  const parts: MentionPart[] = []
  let last = 0
  for (const m of body.matchAll(MENTION_RE)) {
    // Same as the database: the exact capture wins, else drop trailing dots
    // ("valeu @theo." mentions theo).
    const trimmed = m[2].replace(/\.+$/, '')
    const name = usernames.has(m[2].toLowerCase()) ? m[2] : usernames.has(trimmed.toLowerCase()) ? trimmed : null
    if (!name) continue
    const at = m.index + m[1].length
    if (at > last) parts.push({ text: body.slice(last, at), mention: false })
    parts.push({ text: `@${name}`, mention: true })
    last = at + 1 + name.length
  }
  if (last < body.length) parts.push({ text: body.slice(last), mention: false })
  return parts
}

/** The @token right before the caret: where its "@" is and what follows it. */
export function mentionAt(text: string, caret: number): { start: number; query: string } | null {
  const m = TYPING_RE.exec(text.slice(0, caret))
  if (!m) return null
  return { start: m.index + m[1].length, query: m[2] }
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** People whose username or name contains `query`; prefix matches first. At most `limit`. */
export function matchPeople(people: PersonRef[], query: string, limit = 6): PersonRef[] {
  const q = fold(query)
  const rank = (p: PersonRef) => {
    const name = fold(p.display_name)
    if (p.username.startsWith(q)) return 0
    if (name.startsWith(q) || name.includes(` ${q}`)) return 1
    return p.username.includes(q) || name.includes(q) ? 2 : -1
  }
  return people
    .map((p) => ({ p, r: rank(p) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.p.display_name.localeCompare(b.p.display_name))
    .slice(0, limit)
    .map((x) => x.p)
}
