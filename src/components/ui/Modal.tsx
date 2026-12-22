import { Dialog } from 'radix-ui'
import { X } from 'lucide-react'
import type { ReactNode, RefObject } from 'react'
import { useT } from '../../i18n'
import { keepOpenOnToast } from '../../lib/toasts'

interface ModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  children: ReactNode
  className?: string
  /** Field that gets focus on open (default: the first focusable, the close button). */
  initialFocus?: RefObject<HTMLElement | null>
}

export function Modal({ open, onOpenChange, title, description, children, className = 'max-w-md', initialFocus }: ModalProps) {
  const t = useT()
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="anim-fade fixed inset-0 z-40 bg-scrim" />
        <Dialog.Content
          onInteractOutside={keepOpenOnToast}
          onOpenAutoFocus={
            initialFocus
              ? (e) => {
                  e.preventDefault()
                  initialFocus.current?.focus()
                }
              : undefined
          }
          className={`anim-modal fixed top-[12vh] left-1/2 z-50 max-h-[80vh] w-[calc(100vw-2rem)] -translate-x-1/2 overflow-y-auto rounded-xl border border-line bg-surface p-5 shadow-pop outline-none ${className}`}
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-base font-semibold">{title}</Dialog.Title>
              <Dialog.Description className={description ? 'mt-1 text-sm text-muted' : 'sr-only'}>
                {description ?? title}
              </Dialog.Description>
            </div>
            <Dialog.Close className="-mt-1 -mr-1 rounded-md p-1.5 text-muted hover:bg-hover hover:text-fg" aria-label={t.common.close}>
              <X size={16} />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
