import { tr } from '../../i18n'
import { formatShortDate, startOfDay } from '../../lib/dates'
import type { Release, ReleaseStatus } from '../../lib/types'

// Small helpers shared by the Updates list page and the update page.

export const RELEASE_STATUSES: ReleaseStatus[] = ['planning', 'in_progress', 'testing', 'released', 'archived']

/** Released or archived: shown apart, no countdown. */
export function isShipped(status: ReleaseStatus): boolean {
  return status === 'released' || status === 'archived'
}

/** "YYYY-MM-DD" as a LOCAL date (new Date(s) would be UTC midnight, a day early in Brazil). */
export function parseTargetDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Local calendar day as "YYYY-MM-DD". */
export function toDateString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Whole days from today to the target date (negative when late). */
export function daysUntil(target: string, now = Date.now()): number {
  return Math.round((parseTargetDate(target).getTime() - startOfDay(new Date(now)).getTime()) / 86_400_000)
}

export function formatTargetDate(target: string): string {
  return formatShortDate(parseTargetDate(target).toISOString())
}

export type CountdownTone = 'late' | 'soon' | 'normal' | 'quiet'

/** Text and tone of a release's target date ("faltam 4 dias", "2 dias de atraso"). */
export function countdown(release: Release, now = Date.now()): { text: string; tone: CountdownTone } | null {
  const t = tr().releasePages
  if (isShipped(release.status)) {
    return release.released_at ? { text: t.releasedOn(formatShortDate(release.released_at)), tone: 'quiet' } : null
  }
  if (!release.target_date) return null
  const d = daysUntil(release.target_date, now)
  if (d < 0) return { text: t.daysLate(-d), tone: 'late' }
  if (d === 0) return { text: t.today, tone: 'soon' }
  if (d === 1) return { text: t.tomorrow, tone: 'soon' }
  return { text: t.daysLeft(d), tone: 'normal' }
}

/** Short label for the color tile: the version, or the first letter of the name. */
export function releaseMark(release: Pick<Release, 'name' | 'version'>): string {
  return release.version?.trim() || release.name.trim().charAt(0).toUpperCase() || '?'
}

export function percent(done: number, total: number): number {
  return total ? Math.round((done / total) * 100) : 0
}

/** Drag data of a release row (Updates list reorder). */
export interface ReleaseDragData {
  type: 'release'
  releaseId: string
}

export function asReleaseDrag(data: Record<string | symbol, unknown>): ReleaseDragData | null {
  return data.type === 'release' && typeof data.releaseId === 'string' ? (data as unknown as ReleaseDragData) : null
}
