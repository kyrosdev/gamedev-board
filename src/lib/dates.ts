import { getLang, tr, type Lang } from '../i18n'

// Intl formatters are cached per language.
interface Fmts {
  date: Intl.DateTimeFormat
  dateYear: Intl.DateTimeFormat
  time: Intl.DateTimeFormat
  rel: Intl.RelativeTimeFormat
}
const cache = new Map<Lang, Fmts>()

function fmts(): Fmts {
  const lang = getLang()
  let f = cache.get(lang)
  if (!f) {
    f = {
      date: new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' }),
      dateYear: new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric' }),
      time: new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }),
      rel: new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }),
    }
    cache.set(lang, f)
  }
  return f
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso)
  return d.getFullYear() === new Date().getFullYear() ? fmts().date.format(d) : fmts().dateYear.format(d)
}

export function formatTime(iso: string): string {
  return fmts().time.format(new Date(iso))
}

export function formatDateTime(iso: string): string {
  return `${formatShortDate(iso)}, ${formatTime(iso)}`
}

export function formatRelative(iso: string): string {
  const diff = (new Date(iso).getTime() - Date.now()) / 1000
  const abs = Math.abs(diff)
  if (abs < 45) return tr().dates.now
  if (abs < 3600) return fmts().rel.format(Math.round(diff / 60), 'minute')
  if (abs < 86400) return fmts().rel.format(Math.round(diff / 3600), 'hour')
  if (abs < 86400 * 7) return fmts().rel.format(Math.round(diff / 86400), 'day')
  return formatShortDate(iso)
}

export type DueState = 'done' | 'overdue' | 'soon' | 'later'

export function dueState(card: { due_at: string | null; due_done: boolean }, now = Date.now()): DueState | null {
  if (!card.due_at) return null
  if (card.due_done) return 'done'
  const t = new Date(card.due_at).getTime()
  if (t < now) return 'overdue'
  if (t - now < 24 * 3600 * 1000) return 'soon'
  return 'later'
}

/** Value for <input type="datetime-local"> in local time. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function fromLocalInput(value: string): string | null {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

// Calendar day helpers (local time, used by the date picker) ---------------------

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}

/** Moves by whole months and keeps the day of month, clamped to the target month's length. */
export function addMonthsClamped(d: Date, n: number): Date {
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1)
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  return new Date(target.getFullYear(), target.getMonth(), Math.min(d.getDate(), last))
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/** Stable key for a calendar day, e.g. "2026-12-21" (month is 1-based). */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}
