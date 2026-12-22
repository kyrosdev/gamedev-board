import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { Settings2 } from 'lucide-react'
import { templateItemCount, useCardTemplates, type CardTemplate } from '../../api/templates'
import { Pop } from '../ui/Pop'
import { Skeleton } from '../ui/States'
import { useT } from '../../i18n'
import { labelCss } from '../../lib/palette'

/**
 * Lists the workspace's templates; a click calls `onPick`. Controlled
 * (`open`/`onOpenChange`) or not. `note` shows a short line above the list.
 */
export function TemplatePicker({
  workspaceId,
  onPick,
  trigger,
  open,
  onOpenChange,
  note,
}: {
  workspaceId: string
  onPick: (template: CardTemplate) => void
  trigger: ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
  note?: string
}) {
  const t = useT()
  const tt = t.templates
  const navigate = useNavigate()
  const [ownOpen, setOwnOpen] = useState(false)
  const isOpen = open ?? ownOpen
  const setOpen = (o: boolean) => {
    setOwnOpen(o)
    onOpenChange?.(o)
  }
  const templates = useCardTemplates(isOpen ? workspaceId : undefined)
  const list = templates.data ?? []

  return (
    <Pop title={tt.pickTitle} trigger={trigger} open={isOpen} onOpenChange={setOpen}>
      {note ? <p className="mb-2 truncate px-1.5 text-xs text-muted">{note}</p> : null}
      {templates.isPending ? (
        <div className="space-y-1.5">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : list.length === 0 ? (
        <div className="px-1.5 py-1">
          <p className="text-sm">{tt.pickerEmpty}</p>
          <p className="mt-1 text-xs text-muted">{tt.pickerEmptyHint}</p>
        </div>
      ) : (
        <ul className="space-y-0.5">
          {list.map((tpl) => (
            <li key={tpl.id}>
              <button
                type="button"
                onClick={() => onPick(tpl)}
                className="flex w-full items-start gap-2.5 rounded-md p-1.5 text-left text-sm transition-colors duration-(--dur-fast) hover:bg-hover"
              >
                <span
                  className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${tpl.cover_color ? '' : 'border border-line-strong'}`}
                  style={tpl.cover_color ? { background: labelCss(tpl.cover_color) } : undefined}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{tpl.name}</span>
                  <span className="block text-xs text-muted">{tt.summary(tpl.checklists.length, templateItemCount(tpl))}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={() => {
          setOpen(false)
          navigate(`/w/${workspaceId}/settings`)
        }}
        className="mt-2 flex h-8 w-full items-center gap-2 rounded-md px-1.5 text-[13px] text-muted transition-colors duration-(--dur-fast) hover:bg-hover hover:text-fg"
      >
        <Settings2 size={14} /> {tt.manage}
      </button>
    </Pop>
  )
}
