import { useId, useState, type FormEvent } from 'react'
import { useCreateArea, useCreateTeamFunction, useUpdateArea, useUpdateTeamFunction } from '../../../api/teams'
import { useT } from '../../../i18n'
import { errorMessage } from '../../../lib/errors'
import { LABEL_SWATCHES } from '../../../lib/palette'
import type { Area, TeamFunction } from '../../../lib/types'
import { Button } from '../../ui/Button'
import { ColorPicker } from '../../ui/ColorPicker'
import { Modal } from '../../ui/Modal'
import { inputClass, labelClass } from '../../ui/fields'
import { AreaChip } from '../AreaChip'
import { FunctionChip } from '../FunctionChip'

// Same limit as the database check (name 1..40).
const NAME_MAX = 40

function FormError({ error }: { error: string | null }) {
  return error ? (
    <p className="mt-3 text-sm text-danger" role="alert">
      {error}
    </p>
  ) : null
}

/** Create (`area` null) or edit an area: name and color. */
export function AreaDialog({ area, defaultColor, onClose }: { area: Area | null; defaultColor: string; onClose: () => void }) {
  const t = useT()
  const ta = t.teamsAdmin
  const id = useId()
  const [name, setName] = useState(area?.name ?? '')
  const [color, setColor] = useState(area?.color ?? defaultColor)
  const [error, setError] = useState<string | null>(null)
  const create = useCreateArea(true)
  const update = useUpdateArea(true)
  const pending = create.isPending || update.isPending
  const swatches = LABEL_SWATCHES.map((s) => ({ ...s, name: t.labelColors[s.key] }))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return setError(ta.nameRequired)
    const done = { onSuccess: onClose, onError: (err: Error) => setError(errorMessage(err)) }
    if (!area) return create.mutate({ name: trimmed, color }, done)
    const patch = {
      ...(trimmed !== area.name ? { name: trimmed } : {}),
      ...(color !== area.color ? { color } : {}),
    }
    if (!Object.keys(patch).length) return onClose()
    update.mutate({ id: area.id, patch }, done)
  }

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={area ? ta.editArea : ta.newArea}>
      <form onSubmit={submit} noValidate>
        <div className="mb-4 flex h-12 items-center justify-center rounded-lg border border-line">
          <AreaChip area={{ name: name.trim() || '\u00a0', color }} size="md" title="" />
        </div>
        <label className={labelClass} htmlFor={`${id}-name`}>
          {ta.areaName}
        </label>
        <input id={`${id}-name`} autoFocus className={inputClass} maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
        <p className={`${labelClass} mt-4`}>{ta.color}</p>
        <ColorPicker value={color} onChange={(c) => c && setColor(c)} swatches={swatches} />
        <FormError error={error} />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="submit" variant="primary" disabled={pending}>
            {area ? t.common.save : ta.create}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

/** Create (`fn` null, inside `areaId`) or edit a function: name and area. */
export function FunctionDialog({
  fn,
  areaId,
  areas,
  onClose,
}: {
  fn: TeamFunction | null
  areaId: string
  areas: Area[]
  onClose: () => void
}) {
  const t = useT()
  const ta = t.teamsAdmin
  const id = useId()
  const [name, setName] = useState(fn?.name ?? '')
  const [area, setArea] = useState(fn?.area_id ?? areaId)
  const [error, setError] = useState<string | null>(null)
  const create = useCreateTeamFunction(true)
  const update = useUpdateTeamFunction(true)
  const pending = create.isPending || update.isPending
  const areaRow = areas.find((a) => a.id === area) ?? null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return setError(ta.nameRequired)
    const done = { onSuccess: onClose, onError: (err: Error) => setError(errorMessage(err)) }
    if (!fn) return create.mutate({ area_id: area, name: trimmed }, done)
    const patch = {
      ...(trimmed !== fn.name ? { name: trimmed } : {}),
      ...(area !== fn.area_id ? { area_id: area } : {}),
    }
    if (!Object.keys(patch).length) return onClose()
    update.mutate({ id: fn.id, patch }, done)
  }

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={fn ? ta.editFunction : ta.newFunction}>
      <form onSubmit={submit} noValidate>
        <div className="mb-4 flex h-12 items-center justify-center rounded-lg border border-line">
          <FunctionChip fn={{ name: name.trim() || '\u00a0', area: areaRow }} size="md" />
        </div>
        <label className={labelClass} htmlFor={`${id}-name`}>
          {ta.functionName}
        </label>
        <input id={`${id}-name`} autoFocus className={inputClass} maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
        <label className={`${labelClass} mt-4`} htmlFor={`${id}-area`}>
          {t.teams.area}
        </label>
        <select id={`${id}-area`} className={inputClass} value={area} onChange={(e) => setArea(e.target.value)}>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <FormError error={error} />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="submit" variant="primary" disabled={pending}>
            {fn ? t.common.save : ta.create}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
