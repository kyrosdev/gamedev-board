import { getLang } from '../i18n'
import { doneDueState } from '../lib/done'
import { decodeFocusToken, encodeFocusToken, type ReleaseFocus } from '../lib/focus'
import type { BoardCard } from '../lib/types'

export type DueFilter = 'overdue' | 'soon' | 'done' | 'none'

export interface BoardFilter {
  labels: string[]
  members: string[]
  due: DueFilter[]
  q: string
  /** Only cards where I am a member (hotkey q). */
  mine: boolean
  /** Area ids, plus 'none' for cards without an area. */
  areas: string[]
}

export const EMPTY_FILTER: BoardFilter = { labels: [], members: [], due: [], q: '', mine: false, areas: [] }

export function filterCount(f: BoardFilter): number {
  return f.labels.length + f.members.length + f.due.length + f.areas.length + (f.q.trim() ? 1 : 0) + (f.mine ? 1 : 0)
}

interface MatchContext {
  /** Done rule of the board: makeIsDone(lists.data). Without it only due_done counts. */
  isDone?: (card: BoardCard) => boolean
  /** My user id, for `mine`. */
  me?: string | null
}

/** Any-of inside a group, all groups must match (like Trello). */
export function matchesFilter(card: BoardCard, f: BoardFilter, now = Date.now(), ctx: MatchContext = {}): boolean {
  if (f.labels.length && !f.labels.some((id) => card.label_ids.includes(id))) return false
  if (f.members.length && !f.members.some((id) => card.member_ids.includes(id))) return false
  if (f.mine && (!ctx.me || !card.member_ids.includes(ctx.me))) return false
  if (f.areas.length && !f.areas.includes(card.area_id ?? 'none')) return false
  if (f.due.length) {
    const done = ctx.isDone ? ctx.isDone(card) : card.due_done
    const s = doneDueState(card, done, now)
    // "Done" means done by the board rule (done list or due marked done), with or without a date.
    const ok = f.due.some((d) => (d === 'none' ? s === null : d === 'done' ? done : d === s))
    if (!ok) return false
  }
  const lang = getLang()
  const q = f.q.trim().toLocaleLowerCase(lang)
  if (q && !card.title.toLocaleLowerCase(lang).includes(q)) return false
  return true
}

// Board URL filter (?f=...), see docs/essentials-spec.md section 8:
// "r:<focus>;l:<ids>;a:<area ids and/or none>;m:<ids>;d:<due>;me:1;q:<text>", each part only when set,
// q always last (its text may hold ';' or ',').

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const DUE_KEYS: DueFilter[] = ['overdue', 'soon', 'done', 'none']

export function encodeBoardUrlFilter(f: BoardFilter, focus: ReleaseFocus): string {
  const parts: string[] = []
  const r = encodeFocusToken(focus)
  if (r) parts.push(`r:${r}`)
  if (f.labels.length) parts.push(`l:${f.labels.join(',')}`)
  if (f.areas.length) parts.push(`a:${f.areas.join(',')}`)
  if (f.members.length) parts.push(`m:${f.members.join(',')}`)
  if (f.due.length) parts.push(`d:${f.due.join(',')}`)
  if (f.mine) parts.push('me:1')
  if (f.q.trim()) parts.push(`q:${f.q}`)
  return parts.join(';')
}

/** Parses ?f=. Unknown or invalid parts are ignored; focus is null when there is no valid r part. */
export function decodeBoardUrlFilter(value: string | null | undefined): { filter: BoardFilter; focus: ReleaseFocus | null } {
  const filter: BoardFilter = { ...EMPTY_FILTER }
  let focus: ReleaseFocus | null = null
  if (!value) return { filter, focus }
  let rest = value
  const qAt = rest.startsWith('q:') ? 0 : rest.indexOf(';q:')
  if (qAt >= 0) {
    filter.q = rest.slice(qAt === 0 ? 2 : qAt + 3)
    rest = rest.slice(0, qAt)
  }
  const ids = (v: string) => [...new Set(v.split(',').filter((id) => UUID_RE.test(id)))]
  for (const part of rest.split(';')) {
    const i = part.indexOf(':')
    if (i < 0) continue
    const key = part.slice(0, i)
    const val = part.slice(i + 1)
    if (key === 'r') focus = decodeFocusToken(val)
    else if (key === 'l') filter.labels = ids(val)
    else if (key === 'a') filter.areas = [...new Set(val.split(',').filter((id) => id === 'none' || UUID_RE.test(id)))]
    else if (key === 'm') filter.members = ids(val)
    else if (key === 'd') filter.due = DUE_KEYS.filter((d) => val.split(',').includes(d))
    else if (key === 'me') filter.mine = val === '1'
  }
  return { filter, focus }
}

/**
 * Drops label, member and area ids that are not on this board / in this workspace / on the
 * site (a deleted label or area, a link edited by hand): they would hide every card and the
 * popover cannot uncheck them. Each group is pruned only once its list is loaded. Returns `f`
 * itself when nothing changes.
 */
export function pruneFilter(
  f: BoardFilter,
  labels: { id: string }[] | undefined,
  members: { user_id: string }[] | undefined,
  areas: { id: string }[] | undefined,
): BoardFilter {
  const keep = (ids: string[], known: Set<string> | null) => (known ? ids.filter((id) => known.has(id)) : ids)
  const nextLabels = keep(f.labels, labels ? new Set(labels.map((l) => l.id)) : null)
  const nextMembers = keep(f.members, members ? new Set(members.map((m) => m.user_id)) : null)
  const nextAreas = keep(f.areas, areas ? new Set(['none', ...areas.map((a) => a.id)]) : null)
  if (nextLabels.length === f.labels.length && nextMembers.length === f.members.length && nextAreas.length === f.areas.length) return f
  return { ...f, labels: nextLabels, members: nextMembers, areas: nextAreas }
}

/** Updates to offer in a focus picker: open ones, plus the current focus even when released or archived. */
export function focusChoices<R extends { id: string; status: string }>(releases: R[] | undefined, focus: ReleaseFocus): R[] {
  return (releases ?? []).filter((r) => r.id === focus || (r.status !== 'released' && r.status !== 'archived'))
}
