import { useId, useState } from 'react'
import { useT } from '../../i18n'
import { Button } from './Button'
import { Modal } from './Modal'
import { inputClass, labelClass } from './fields'

/** Small rename dialog for things renamed from a menu (board tile, sidebar workspace). */
export function RenameDialog({
  open,
  onOpenChange,
  title,
  label,
  value,
  onSave,
  maxLength = 120,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  title: string
  label: string
  value: string
  onSave: (name: string) => void
  maxLength?: number
}) {
  const t = useT()
  const id = useId()
  const [name, setName] = useState(value)
  // Start from the current name each time the dialog opens.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setName(value)
  }
  const trimmed = name.trim()

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={title}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!trimmed) return
          if (trimmed !== value) onSave(trimmed)
          onOpenChange(false)
        }}
      >
        <label className={labelClass} htmlFor={id}>
          {label}
        </label>
        <input
          id={id}
          autoFocus
          className={inputClass}
          maxLength={maxLength}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
        />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t.common.cancel}
          </Button>
          <Button type="submit" variant="primary" disabled={!trimmed}>
            {t.common.save}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
