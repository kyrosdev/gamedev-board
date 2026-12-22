import { useCallback, useSyncExternalStore, type ReactNode } from 'react'
import { Dialog, Popover } from 'radix-ui'
import { X } from 'lucide-react'
import { useT } from '../../i18n'
import { keepOpenOnToast } from '../../lib/toasts'

interface PopProps {
  trigger: ReactNode
  title: string
  children: ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
  align?: 'start' | 'center' | 'end'
  side?: 'top' | 'right' | 'bottom' | 'left'
  width?: string
  /** Opt-in: below the sm breakpoint, render as a full-width bottom sheet instead of a popover. */
  sheet?: boolean
  /**
   * Opt-in for tall content: keep the whole popover on screen without an inner scrollbar.
   * From the md breakpoint up it opens beside the trigger (left, or right when `side` is 'right')
   * and slides vertically to stay inside the viewport; below md it opens below or above.
   */
  fit?: boolean
}

/**
 * Radix focuses the first tabbable element on open (the close button). A field
 * marked `data-autofocus` gets the focus instead (React's autoFocus loses to it).
 */
function focusMarkedField(e: Event) {
  const field = (e.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>('[data-autofocus]')
  if (!field) return
  e.preventDefault()
  field.focus()
}

const MOBILE_QUERY = '(max-width: 639.98px)'
const WIDE_QUERY = '(min-width: 768px)'

function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (cb: () => void) => {
      const mq = window.matchMedia(query)
      mq.addEventListener('change', cb)
      return () => mq.removeEventListener('change', cb)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

/** Popover with a small titled header, used for card and board actions. */
export function Pop({ trigger, title, children, open, onOpenChange, align = 'start', side = 'bottom', width = 'w-72', sheet = false, fit = false }: PopProps) {
  const t = useT()
  const mobile = useMedia(MOBILE_QUERY)
  const wide = useMedia(WIDE_QUERY)
  const beside = fit && wide
  const placement = !fit ? side : wide ? (side === 'right' ? 'right' : 'left') : side === 'top' ? 'top' : 'bottom'

  if (sheet && mobile) {
    return (
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="anim-fade fixed inset-0 z-50 bg-scrim" />
          <Dialog.Content
            aria-describedby={undefined}
            onInteractOutside={keepOpenOnToast}
            onOpenAutoFocus={focusMarkedField}
            className="anim-sheet fixed inset-x-0 bottom-0 z-50 max-h-[90vh] overflow-y-auto rounded-t-xl border-t border-line bg-surface p-3 pb-6 shadow-pop outline-none"
          >
            <div className="mb-2 flex items-center justify-between">
              <Dialog.Title className="pl-1 text-[13px] font-semibold text-muted">{title}</Dialog.Title>
              <Dialog.Close className="rounded-md p-1 text-muted hover:bg-hover hover:text-fg" aria-label={t.common.close}>
                <X size={16} />
              </Dialog.Close>
            </div>
            {children}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    )
  }

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align={align}
          side={placement}
          sideOffset={6}
          collisionPadding={8}
          sticky={beside ? 'always' : 'partial'}
          onOpenAutoFocus={focusMarkedField}
          className={`anim-pop z-50 ${width} ${fit ? 'max-h-(--radix-popover-content-available-height)' : 'max-h-[min(70vh,var(--radix-popover-content-available-height))]'} max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-line bg-surface p-3 shadow-pop outline-none`}
        >
          <div className="mb-2 flex items-center justify-between">
            <h3 className="pl-1 text-[13px] font-semibold text-muted">{title}</h3>
            <Popover.Close className="rounded-md p-1 text-muted hover:bg-hover hover:text-fg" aria-label={t.common.close}>
              <X size={14} />
            </Popover.Close>
          </div>
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
