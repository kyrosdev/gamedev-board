import type { ReactNode } from 'react'
import { Check, Filter } from 'lucide-react'
import { useAreas } from '../api/teams'
import { Button } from '../components/ui/Button'
import { Pop } from '../components/ui/Pop'
import { Avatar } from '../components/ui/Avatar'
import { inputClass } from '../components/ui/fields'
import { useT } from '../i18n'
import type { ReleaseFocus } from '../lib/focus'
import { colorName, labelCss, labelInkFor } from '../lib/palette'
import type { Label, Release, WorkspaceMember } from '../lib/types'
import { EMPTY_FILTER, filterCount, focusChoices, type BoardFilter, type DueFilter } from './filters'

interface FilterPopoverProps {
  filter: BoardFilter
  onChange: (f: BoardFilter) => void
  labels: Label[]
  members: WorkspaceMember[]
  /** Updates of the workspace and the resolved focus: the Update group edits the workspace focus. */
  releases: Release[]
  focus: ReleaseFocus
  onFocusChange: (f: ReleaseFocus) => void
  open: boolean
  onOpenChange: (open: boolean) => void
}

function toggle<T>(arr: T[], v: T): T[] {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]
}

const rowClass =
  'flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm transition-[background-color] duration-150 hover:bg-hover'

function Row({ checked, onClick, children }: { checked: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={checked} className={rowClass}>
      <span
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${checked ? 'border-accent bg-accent text-white' : 'border-line-strong'}`}
      >
        {checked ? <Check size={12} strokeWidth={3} /> : null}
      </span>
      {children}
    </button>
  )
}

/** Single choice row (round mark), for the update focus. A toggle button like Row (no radio roving). */
function RadioRow({ checked, onClick, children }: { checked: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={checked} onClick={onClick} className={rowClass}>
      <span
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-[border-color] duration-150 ${checked ? 'border-accent' : 'border-line-strong'}`}
      >
        {checked ? <span className="anim-check size-2 rounded-full bg-accent" /> : null}
      </span>
      {children}
    </button>
  )
}

/** Color dot of an update (palette key or hex). */
export function ReleaseDot({ color, className = '' }: { color: string; className?: string }) {
  return <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${className}`} style={{ background: labelCss(color) }} />
}

/**
 * Update focus choices: All, each open update (plus the current focus), and
 * backlog. Used by the filter popover and the focus selector.
 */
export function ReleaseFocusOptions({
  releases,
  focus,
  onChange,
}: {
  releases: Release[]
  focus: ReleaseFocus
  onChange: (f: ReleaseFocus) => void
}) {
  const t = useT()
  const choices = focusChoices(releases, focus)
  return (
    <div role="group" aria-label={t.releases.update}>
      <RadioRow checked={focus === 'all'} onClick={() => onChange('all')}>
        {t.releases.all}
      </RadioRow>
      {choices.map((r) => (
        <RadioRow key={r.id} checked={focus === r.id} onClick={() => onChange(r.id)}>
          <ReleaseDot color={r.color} />
          <span className="min-w-0 flex-1 truncate">{r.name}</span>
          {r.version ? <span className="shrink-0 font-mono text-xs text-muted tabular-nums">{r.version}</span> : null}
        </RadioRow>
      ))}
      <RadioRow checked={focus === 'none'} onClick={() => onChange('none')}>
        <span aria-hidden className="size-2.5 shrink-0 rounded-full border border-dashed border-line-strong" />
        {t.releases.backlog}
      </RadioRow>
      {!choices.length ? <p className="px-2 pt-1 text-xs text-faint">{t.releaseFocus.noOpen}</p> : null}
    </div>
  )
}

export function FilterPopover({ filter, onChange, labels, members, releases, focus, onFocusChange, open, onOpenChange }: FilterPopoverProps) {
  const t = useT()
  const dueOptions: { key: DueFilter; label: string }[] = [
    { key: 'overdue', label: t.filter.overdue },
    { key: 'soon', label: t.filter.soon },
    { key: 'done', label: t.filter.done },
    { key: 'none', label: t.filter.none },
  ]
  // The badge counts the filter only: an active focus already shows as a chip in the header.
  const count = filterCount(filter)
  const clearable = count > 0 || focus !== 'all'
  const showFocus = releases.length > 0 || focus !== 'all'
  const areas = useAreas().data ?? []
  const showAreas = areas.length > 0 || filter.areas.length > 0
  return (
    <Pop
      title={t.filter.title}
      open={open}
      onOpenChange={onOpenChange}
      align="end"
      width="w-80"
      trigger={
        <Button variant="onColor" size="sm" aria-keyshortcuts="f">
          <Filter size={16} />
          <span className="hidden sm:inline">{t.filter.button}</span>
          {count ? <span className="rounded bg-white/25 px-1.5 font-mono text-xs tabular-nums">{count}</span> : null}
        </Button>
      }
    >
      <input
        autoFocus
        className={inputClass}
        placeholder={t.filter.keyword}
        value={filter.q}
        onChange={(e) => onChange({ ...filter, q: e.target.value })}
      />
      {showFocus ? (
        <>
          <p className="mt-3 mb-1 px-1 text-xs font-medium text-faint">{t.releases.update}</p>
          <ReleaseFocusOptions releases={releases} focus={focus} onChange={onFocusChange} />
        </>
      ) : null}
      <p className="mt-3 mb-1 px-1 text-xs font-medium text-faint">{t.filter.due}</p>
      {dueOptions.map((o) => (
        <Row key={o.key} checked={filter.due.includes(o.key)} onClick={() => onChange({ ...filter, due: toggle(filter.due, o.key) })}>
          {o.label}
        </Row>
      ))}
      <p className="mt-3 mb-1 px-1 text-xs font-medium text-faint">{t.filter.members}</p>
      <Row checked={filter.mine} onClick={() => onChange({ ...filter, mine: !filter.mine })}>
        <span className="flex-1">{t.releaseFocus.mine}</span>
        <kbd className="rounded border border-line-strong bg-well px-1.5 font-sans text-[11px] text-muted">q</kbd>
      </Row>
      {members.map((m) => (
        <Row
          key={m.user_id}
          checked={filter.members.includes(m.user_id)}
          onClick={() => onChange({ ...filter, members: toggle(filter.members, m.user_id) })}
        >
          <Avatar name={m.profiles?.display_name} color={m.profiles?.avatar_color} path={m.profiles?.avatar_path} size={24} />
          <span className="truncate">{m.profiles?.display_name ?? t.common.formerMember}</span>
        </Row>
      ))}
      {showAreas ? (
        <>
          <p className="mt-3 mb-1 px-1 text-xs font-medium text-faint">{t.teams.areas}</p>
          {areas.map((a) => (
            <Row key={a.id} checked={filter.areas.includes(a.id)} onClick={() => onChange({ ...filter, areas: toggle(filter.areas, a.id) })}>
              <ReleaseDot color={a.color} />
              <span className="min-w-0 flex-1 truncate">{a.name}</span>
            </Row>
          ))}
          <Row checked={filter.areas.includes('none')} onClick={() => onChange({ ...filter, areas: toggle(filter.areas, 'none') })}>
            <span aria-hidden className="size-2.5 shrink-0 rounded-full border border-dashed border-line-strong" />
            <span className="min-w-0 flex-1 truncate">{t.teams.noArea}</span>
          </Row>
        </>
      ) : null}
      {labels.length ? <p className="mt-3 mb-1 px-1 text-xs font-medium text-faint">{t.filter.labels}</p> : null}
      {labels.map((l) => (
        <Row key={l.id} checked={filter.labels.includes(l.id)} onClick={() => onChange({ ...filter, labels: toggle(filter.labels, l.id) })}>
          <span
            className="h-6 flex-1 truncate rounded px-2 text-sm leading-6 font-medium"
            style={{ background: labelCss(l.color), color: labelInkFor(l.color) }}
          >
            {l.name || colorName(l.color, t.labelColors)}
          </span>
        </Row>
      ))}
      {clearable ? (
        <Button
          className="mt-3 w-full"
          onClick={() => {
            onChange(EMPTY_FILTER)
            onFocusChange('all')
          }}
        >
          {t.filter.clear}
        </Button>
      ) : null}
    </Pop>
  )
}
