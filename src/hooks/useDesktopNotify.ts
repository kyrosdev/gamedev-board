import { useSyncExternalStore } from 'react'

/**
 * Windows/macOS notifications for new inbox rows while the site is open in a
 * background tab or a window without focus (Notification API, no push: with
 * the site closed nothing arrives). Needs the browser permission once; the
 * user can switch it off here without touching the browser setting.
 */
export type DesktopState = 'unsupported' | 'blocked' | 'ask' | 'on' | 'off'

const KEY = 'desktop-notify'
// Last time any tab of the site had focus (shared through localStorage).
const FOCUS_KEY = 'desktop-notify-focus'
const FOCUS_FRESH_MS = 6000
const TAB = Math.random().toString(36).slice(2)
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

const supported = () => typeof window !== 'undefined' && 'Notification' in window && window.isSecureContext

function prefOff(): boolean {
  try {
    return localStorage.getItem(KEY) === 'off'
  } catch {
    return false
  }
}

function setPref(on: boolean) {
  try {
    if (on) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, 'off')
  } catch {
    // Private mode: the choice lasts only for this page.
  }
}

function read(): DesktopState {
  if (!supported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  if (Notification.permission === 'default') return 'ask'
  return prefOff() ? 'off' : 'on'
}

function markFocus() {
  if (!document.hasFocus()) return
  try {
    localStorage.setItem(FOCUS_KEY, `${TAB}:${Date.now()}`)
  } catch {
    // Without storage each tab only knows about itself.
  }
}

/** True while another tab of the site is (or just was) the one in use. */
function otherTabInUse(): boolean {
  try {
    const [tab, at] = (localStorage.getItem(FOCUS_KEY) ?? '').split(':')
    return tab !== TAB && Date.now() - Number(at) < FOCUS_FRESH_MS
  } catch {
    return false
  }
}

if (typeof window !== 'undefined') {
  // The permission can change in the site settings (lock icon) while the page
  // is open, and the on/off choice in another tab.
  document.addEventListener('visibilitychange', emit)
  window.addEventListener('focus', () => {
    markFocus()
    emit()
  })
  window.addEventListener('storage', (e) => e.key === KEY && emit())
  navigator.permissions
    ?.query({ name: 'notifications' })
    .then((status) => status.addEventListener('change', emit))
    .catch(() => {
      // Safari does not know this permission name.
    })
  // A focused tab keeps saying so, so background tabs stay quiet meanwhile.
  setInterval(markFocus, FOCUS_FRESH_MS / 2)
  markFocus()
}

export function useDesktopNotify(): DesktopState {
  return useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, read)
}

/** Asks for the permission when needed (call from a click) and switches it on. */
export async function enableDesktopNotify(): Promise<DesktopState> {
  if (!supported()) return 'unsupported'
  setPref(true)
  if (Notification.permission === 'default') {
    try {
      // Old Safari takes a callback and returns nothing; newer browsers return a promise.
      await new Promise<NotificationPermission>((resolve) => {
        const ret = Notification.requestPermission(resolve) as Promise<NotificationPermission> | undefined
        ret?.then(resolve, () => resolve(Notification.permission))
      })
    } catch {
      // Refused to ask: read() reports what the browser decided.
    }
  }
  emit()
  return read()
}

export function disableDesktopNotify() {
  setPref(false)
  emit()
}

const ICON = `${import.meta.env.BASE_URL}favicon.svg`

/**
 * Shows one system notification when switched on and nobody is looking at
 * the site (this tab hidden or unfocused, and no other tab of it in use).
 * `always` skips those checks (the confirmation right after switching on).
 * The tag makes every tab replace the same notification instead of stacking.
 */
export function showDesktop(
  opts: { title: string; body?: string; tag: string; onClick?: () => void },
  always = false,
): void {
  if (read() !== 'on') return
  if (!always && ((document.visibilityState === 'visible' && document.hasFocus()) || otherTabInUse())) return
  try {
    const n = new Notification(opts.title, { body: opts.body, tag: opts.tag, icon: ICON })
    n.onclick = () => {
      window.focus()
      opts.onClick?.()
      n.close()
    }
  } catch {
    // Some mobile browsers only allow notifications from a service worker.
  }
}
