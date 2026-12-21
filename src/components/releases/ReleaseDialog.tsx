import { useRef, useState } from 'react'
import { CalendarDays, Palette, X } from 'lucide-react'
import { useCreateRelease, useUpdateRelease, type ReleasePatch } from '../../api/releases'
import { useNow } from '../../hooks/useNow'
import { useT } from '../../i18n'
import { isHex } from '../../lib/color'
import { LABEL_SWATCHES, colorName, labelCss } from '../../lib/palette'
import type { Release, ReleaseStatus } from '../../lib/types'
import { Button, IconButton } from '../ui/Button'
import { ColorPicker } from '../ui/ColorPicker'
import { DateRangeCalendar } from '../ui/DateRangeCalendar'
import { Modal } from '../ui/Modal'
import { Pop } from '../ui/Pop'
import { inputClass, labelClass } from '../ui/fields'
import { ReleaseMark, StatusDot, StatusPill, TargetDate } from './ReleaseBits'
import { RELEASE_STATUSES, formatTargetDate, parseTargetDate, toDateString } from './releaseMeta'

interface Draft {
  name: string
  version: string
  color: string
  status: ReleaseStatus
  target: string | null
}

function draftOf(release: Release | null | undefined): Draft {
  return {
    name: release?.name ?? '',
    version: release?.version ?? '',
    color: release?.color ?? 'blue',
    status: release?.status ?? 'planning',
    target: release?.target_date ?? null,
  }
}

/** Create (no `release`) or edit an update: name, version, color, target date, status. */
export function ReleaseDialog({
  wsId,
  release,
  open,
  onOpenChange,
}: {
  wsId: string
  release?: Release | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const t = useT()
  const s = t.releasePages
  const create = useCreateRelease(wsId)
  const update = useUpdateRelease(wsId)
  const now = useNow()
  const [draft, setDraft] = useState<Draft>(() => draftOf(release))
  // The values the form opened with: the edit patch carries only the fields the user changed,
  // so a live change by someone else to another field is not reverted on save.
  const [base, setBase] = useState<Draft>(() => draftOf(release))
  const [colorOpen, setColorOpen] = useState(false)
  const [dateOpen, setDateOpen] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)

  // Fresh form every time the dialog opens (state adjusted during render, no effect).
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setDraft(draftOf(release))
      setBase(draftOf(release))
    }
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }))
  const name = draft.name.trim()
  const version = draft.version.trim()
  const editing = !!release
  const swatches = LABEL_SWATCHES.map((sw) => ({ ...sw, name: t.labelColors[sw.key] }))
  const custom = isHex(draft.color)

  const pending = create.isPending || update.isPending
  const submit = () => {
    if (!name || pending) return
    const fields = { name, version: version || null, color: draft.color, status: draft.status, target_date: draft.target }
    if (!release) {
      create.mutate(fields, { onSuccess: () => onOpenChange(false) })
      return
    }
    const patch: ReleasePatch = {}
    if (fields.name !== base.name.trim()) patch.name = fields.name
    if (fields.version !== (base.version.trim() || null)) patch.version = fields.version
    if (fields.color !== base.color) patch.color = fields.color
    if (fields.status !== base.status) patch.status = fields.status
    if (fields.target_date !== base.target) patch.target_date = fields.target_date
    if (!Object.keys(patch).length) {
      onOpenChange(false)
      return
    }
    // Closes only on success: on an error (e.g. duplicate version) the edits stay in the form.
    update.mutate({ id: release.id, patch }, { onSuccess: () => onOpenChange(false) })
  }

  // What the row on the Updates list will look like.
  const preview: Release = {
    id: release?.id ?? 'preview',
    workspace_id: wsId,
    name: name || s.previewName,
    version: version || null,
    color: draft.color,
    status: draft.status,
    target_date: draft.target,
    position: '',
    released_at: release?.released_at ?? null,
    created_by: null,
    created_at: '',
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={editing ? s.editTitle : s.createTitle} className="max-w-lg" initialFocus={nameRef}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="mb-5 flex items-center gap-3 rounded-xl border border-line bg-well p-3">
          <ReleaseMark release={preview} size={44} />
          <div className="min-w-0 flex-1">
            <p className={`truncate text-[15px] font-semibold ${name ? '' : 'text-faint'}`}>{preview.name}</p>
            <div className="mt-1 flex min-w-0 items-center gap-2">
              <StatusPill status={draft.status} />
              <TargetDate release={preview} now={now} />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-[1fr_9rem] gap-3">
          <div>
            <label className={labelClass} htmlFor="release-name">
              {s.name}
            </label>
            <input
              id="release-name"
              ref={nameRef}
              required
              className={inputClass}
              maxLength={80}
              placeholder={s.namePlaceholder}
              value={draft.name}
              onChange={(e) => set('name', e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="release-version">
              {s.version} <span className="font-normal text-faint">({s.optional})</span>
            </label>
            <input
              id="release-version"
              className={`${inputClass} font-mono`}
              maxLength={20}
              placeholder={s.versionPlaceholder}
              spellCheck={false}
              autoComplete="off"
              value={draft.version}
              onChange={(e) => set('version', e.target.value)}
            />
          </div>
        </div>

        <p className={`${labelClass} mt-4`}>{s.color}</p>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={s.color}>
          {swatches.map((sw) => {
            const active = draft.color === sw.key
            return (
              <button
                key={sw.key}
                type="button"
                aria-pressed={active}
                aria-label={sw.name}
                title={sw.name}
                onClick={() => set('color', sw.key)}
                className={`size-7 rounded-full border border-black/10 transition-[transform,box-shadow] duration-(--dur-fast) ease-(--ease-back) hover:scale-110 ${active ? 'scale-110 ring-2 ring-accent ring-offset-2 ring-offset-surface' : ''}`}
                style={{ background: sw.color }}
              />
            )
          })}
          <Pop
            title={s.pickColor}
            open={colorOpen}
            onOpenChange={setColorOpen}
            width="w-80"
            trigger={
              <button
                type="button"
                aria-label={s.pickColor}
                title={custom ? colorName(draft.color, t.labelColors) : s.pickColor}
                className={`flex size-7 items-center justify-center rounded-full border border-dashed border-line-strong text-muted transition-[transform,box-shadow,color] duration-(--dur-fast) ease-(--ease-back) hover:scale-110 hover:text-fg ${custom ? 'scale-110 border-solid ring-2 ring-accent ring-offset-2 ring-offset-surface' : ''}`}
                style={custom ? { background: labelCss(draft.color) } : undefined}
              >
                {custom ? null : <Palette size={14} />}
              </button>
            }
          >
            <ColorPicker value={draft.color} onChange={(c) => c && set('color', c)} swatches={swatches} />
          </Pop>
        </div>

        <div className="mt-4">
          <div>
            <p className={labelClass}>{s.targetDate}</p>
            <div className="flex max-w-xs gap-1">
              <Pop
                title={s.targetDate}
                open={dateOpen}
                onOpenChange={setDateOpen}
                width="w-72"
                trigger={
                  <button type="button" className={`${inputClass} flex items-center gap-2 text-left`}>
                    <CalendarDays size={16} className="shrink-0 text-faint" />
                    <span className={`truncate whitespace-nowrap ${draft.target ? 'font-mono tabular-nums' : 'text-faint'}`}>
                      {draft.target ? formatTargetDate(draft.target) : s.pickDate}
                    </span>
                  </button>
                }
              >
                <DateRangeCalendar
                  start={null}
                  due={draft.target ? parseTargetDate(draft.target) : null}
                  reveal={draft.target ? parseTargetDate(draft.target) : null}
                  onSelect={(day) => {
                    set('target', toDateString(day))
                    setDateOpen(false)
                  }}
                />
              </Pop>
              {draft.target ? (
                <IconButton size="md" label={s.clearDate} onClick={() => set('target', null)}>
                  <X size={16} />
                </IconButton>
              ) : null}
            </div>
          </div>
        </div>

        <p className={`${labelClass} mt-4`}>{s.status}</p>
        <div role="group" aria-label={s.status} className="flex flex-wrap gap-1.5">
          {RELEASE_STATUSES.map((st) => {
            const active = draft.status === st
            return (
              <button
                key={st}
                type="button"
                aria-pressed={active}
                onClick={() => set('status', st)}
                className={`inline-flex h-8 items-center gap-2 rounded-lg border px-3 text-sm transition-[background-color,border-color,color] duration-(--dur-fast) ${active ? 'border-accent bg-accent-soft font-medium text-fg' : 'border-line text-muted hover:bg-hover hover:text-fg'}`}
              >
                <StatusDot status={st} className="size-2" />
                {t.releases.status[st]}
              </button>
            )
          })}
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t.common.cancel}
          </Button>
          <Button type="submit" variant="primary" disabled={!name || pending}>
            {editing ? s.save : s.create}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
