/**
 * For a modal's onInteractOutside: toasts stay clickable above modals (App
 * Toaster), and a click on one ("Abrir", close) must not close the modal.
 */
export function keepOpenOnToast(e: { target: EventTarget | null; preventDefault: () => void }) {
  if (e.target instanceof Element && e.target.closest('[data-sonner-toaster]')) e.preventDefault()
}
