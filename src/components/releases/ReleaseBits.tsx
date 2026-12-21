import { CalendarDays } from 'lucide-react'
import { useT } from '../../i18n'
import { labelCss, labelInkFor } from '../../lib/palette'
import type { Release, ReleaseStatus } from '../../lib/types'
import { countdown, formatTargetDate, isShipped, releaseMark, type CountdownTone } from './releaseMeta'

// Visual pieces shared by the Updates list and the update page.

const statusTone: Record<ReleaseStatus, { pill: string; dot: string }> = {
  planning: { pill: 'bg-hover text-muted', dot: 'bg-faint' },
  in_progress: { pill: 'bg-accent-soft text-accent-text', dot: 'bg-accent' },
  testing: { pill: 'bg-warning-soft text-fg', dot: 'bg-warning' },
  released: { pill: 'bg-success-soft text-fg', dot: 'bg-success' },
  archived: { pill: 'bg-hover text-faint', dot: 'bg-line-strong' },
}

export function StatusDot({ status, className = '' }: { status: ReleaseStatus; className?: string }) {
  return <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${statusTone[status].dot} ${className}`} />
}

export function StatusPill({ status }: { status: ReleaseStatus }) {
  const t = useT().releases
  return (
    <span className={`inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap ${statusTone[status].pill}`}>
      <StatusDot status={status} />
      {t.status[status]}
    </span>
  )
}

/** Square in the update's color with its version (or initial). */
export function ReleaseMark({ release, size = 40 }: { release: Pick<Release, 'name' | 'version' | 'color'>; size?: number }) {
  const mark = releaseMark(release)
  const long = mark.length > 4
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-lg font-mono font-semibold tabular-nums shadow-tile transition-[background-color,color] duration-(--dur-base) select-none"
      style={{
        width: size,
        height: size,
        background: labelCss(release.color),
        color: labelInkFor(release.color),
        fontSize: Math.round(size * (long ? 0.24 : 0.3)),
        letterSpacing: '-0.02em',
      }}
    >
      <span className="max-w-full truncate px-1">{mark}</span>
    </span>
  )
}

/** done/total bar in the update's color. Grows with a transform, so it stays on the compositor. */
export function ProgressBar({ done, total, color, className = 'h-1.5' }: { done: number; total: number; color: string; className?: string }) {
  const ratio = total ? done / total : 0
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      className={`w-full overflow-hidden rounded-full bg-hover ${className}`}
    >
      <div
        className="h-full w-full origin-left rounded-full transition-transform duration-(--dur-slow) ease-(--ease-out)"
        style={{ background: labelCss(color), transform: `scaleX(${ratio})` }}
      />
    </div>
  )
}

const toneClass: Record<CountdownTone, string> = {
  late: 'text-danger font-medium',
  soon: 'text-warning font-medium',
  normal: 'text-muted',
  quiet: 'text-faint',
}

/** "24 dez · faltam 4 dias"; red when late. */
export function TargetDate({ release, now }: { release: Release; now: number }) {
  const t = useT().releasePages
  const cd = countdown(release, now)
  // Shipped updates show when they shipped; the target date only when that is unknown.
  const showDate = !!release.target_date && (!isShipped(release.status) || !release.released_at)
  if (!showDate && !cd) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-faint">
        <CalendarDays size={14} className="shrink-0" />
        {t.noDate}
      </span>
    )
  }
  return (
    // Wraps instead of truncating on narrow rows: the countdown drops to its own line, whole.
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
      <CalendarDays size={14} className={`shrink-0 ${cd?.tone === 'late' ? 'text-danger' : 'text-faint'}`} />
      {showDate ? <span className="shrink-0 font-mono whitespace-nowrap text-muted tabular-nums">{formatTargetDate(release.target_date!)}</span> : null}
      {showDate && cd ? <span className="text-faint">·</span> : null}
      {cd ? <span className={`whitespace-nowrap ${toneClass[cd.tone]}`}>{cd.text}</span> : null}
    </span>
  )
}
