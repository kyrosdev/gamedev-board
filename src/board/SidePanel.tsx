import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { IconButton } from '../components/ui/Button'
import { useT } from '../i18n'

/** Right-hand drawer over the board (archive, activity). */
export function SidePanel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const t = useT()
  return (
    <aside
      className="anim-panel absolute top-0 right-0 bottom-0 z-30 flex w-full flex-col border-l border-line bg-surface shadow-pop sm:w-90"
      data-state="open"
      aria-label={title}
    >
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-line px-4">
        <h2 className="text-sm font-medium">{title}</h2>
        <IconButton label={t.common.close} onClick={onClose}>
          <X size={16} />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">{children}</div>
    </aside>
  )
}
