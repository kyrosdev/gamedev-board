import { CalendarDays, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { useLang, useT } from '../../i18n'
import { labelCss } from '../../lib/palette'
import type { Release } from '../../lib/types'
import { Button, IconButton } from '../ui/Button'
import { Menu, MenuItem } from '../ui/Menu'
import { ProgressBar, ReleaseMark, StatusPill } from './ReleaseBits'
import { countdown, isShipped, parseTargetDate, percent } from './releaseMeta'

interface ReleaseHeroProps {
  release: Release
  done: number
  total: number
  now: number
  canManage: boolean
  onEdit: () => void
  onDelete: () => void
}

/** Header of the update page: identity, target date countdown and progress. */
export function ReleaseHero({ release, done, total, now, canManage, onEdit, onDelete }: ReleaseHeroProps) {
  const t = useT()
  const s = t.releasePages
  const lang = useLang()
  const cd = countdown(release, now)
  const late = cd?.tone === 'late'
  const pct = percent(done, total)
  const longDate =
    release.target_date && !isShipped(release.status)
      ? new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }).format(
          parseTargetDate(release.target_date),
        )
      : null
  const headline = cd ? cd.text.charAt(0).toLocaleUpperCase(lang) + cd.text.slice(1) : s.noDate

  return (
    <header className="overflow-hidden rounded-2xl border border-line bg-surface shadow-tile">
      <div aria-hidden className="h-1.5 transition-[background-color] duration-(--dur-base)" style={{ background: labelCss(release.color) }} />
      <div className="p-5 sm:p-6">
        <div className="flex items-center gap-4">
          <ReleaseMark release={release} size={60} />
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
            <h1 className="min-w-0 truncate text-2xl leading-tight font-semibold">{release.name}</h1>
            <StatusPill status={release.status} />
          </div>
          {canManage ? (
            <div className="flex shrink-0 items-center gap-1">
              <Button size="sm" onClick={onEdit} aria-label={s.edit} title={s.edit}>
                <Pencil size={14} /> <span className="hidden sm:inline">{s.edit}</span>
              </Button>
              <Menu trigger={<IconButton label={s.actions}><MoreHorizontal size={16} /></IconButton>}>
                <MenuItem icon={<Trash2 size={14} />} danger onSelect={onDelete}>
                  {s.delete}
                </MenuItem>
              </Menu>
            </div>
          ) : null}
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className={`rounded-xl border px-4 py-3 transition-colors duration-(--dur-base) ${late ? 'border-danger/30 bg-danger-soft' : 'border-line bg-well'}`}>
            <p className="flex items-center gap-1.5 text-xs text-muted">
              <CalendarDays size={14} className={late ? 'text-danger' : 'text-faint'} />
              {s.targetDate}
            </p>
            <p className={`mt-1 text-lg font-semibold ${late ? 'text-danger' : cd?.tone === 'soon' ? 'text-warning' : cd ? '' : 'text-faint'}`}>
              {headline}
            </p>
            {longDate ? <p className="mt-0.5 text-xs text-muted first-letter:uppercase">{longDate}</p> : null}
          </div>
          <div className="rounded-xl border border-line bg-well px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-xs text-muted">{s.progressLabel}</p>
              <p className="text-xs text-muted">{total ? s.heroProgress(done, total) : s.noCards}</p>
            </div>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums">{s.percent(pct)}</p>
            <ProgressBar done={done} total={total} color={release.color} className="mt-2 h-2" />
          </div>
        </div>
      </div>
    </header>
  )
}
