import { useId, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { templateErrorMessage, templateFromCard, useSaveTemplate } from '../../api/templates'
import { Button } from '../ui/Button'
import { Pop } from '../ui/Pop'
import { inputClass, labelClass } from '../ui/fields'
import { useT } from '../../i18n'
import type { CardDetail } from '../../lib/types'

/** "Salvar como modelo": names the template (default: the card title) and saves it. */
export function SaveAsTemplate({ card, workspaceId, trigger }: { card: CardDetail; workspaceId: string; trigger: ReactNode }) {
  const t = useT()
  const tt = t.templates
  const id = useId()
  const save = useSaveTemplate(workspaceId)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const trimmed = name.trim()

  const onOpenChange = (o: boolean) => {
    // Start from the card title each time it opens.
    if (o) setName(card.title.slice(0, 80))
    setOpen(o)
  }

  const submit = async () => {
    if (!trimmed || save.isPending) return
    try {
      await save.mutateAsync({ patch: templateFromCard(card, trimmed) })
      toast.success(tt.saved(trimmed))
      setOpen(false)
    } catch (e) {
      toast.error(templateErrorMessage(e))
    }
  }

  return (
    <Pop title={tt.saveAs} trigger={trigger} open={open} onOpenChange={onOpenChange}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <label className={labelClass} htmlFor={id}>
          {tt.nameLabel}
        </label>
        <input
          id={id}
          autoFocus
          data-autofocus
          className={inputClass}
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
        />
        <p className="mt-2 text-xs text-muted">{tt.saveHint}</p>
        <div className="mt-3 flex justify-end">
          <Button type="submit" variant="primary" size="sm" disabled={!trimmed || save.isPending}>
            {t.common.save}
          </Button>
        </div>
      </form>
    </Pop>
  )
}
