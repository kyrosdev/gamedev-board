import { useEffect, useRef } from 'react'

/** True when the event comes from a field where typing should not trigger shortcuts. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

/**
 * Single-key shortcuts (no modifiers), ignored while typing or while a
 * dialog/popover is open.
 */
export function useHotkeys(map: Record<string, () => void>, enabled = true): void {
  const ref = useRef(map)
  useEffect(() => {
    ref.current = map
  })
  useEffect(() => {
    if (!enabled) return
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      if (isTypingTarget(e.target)) return
      if (document.querySelector('[role="dialog"][data-state="open"], [data-radix-popper-content-wrapper]')) return
      const fn = ref.current[e.key]
      if (fn) {
        e.preventDefault()
        fn()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled])
}

/**
 * Two-key sequences such as 'g m' (press g, then m within a second). Same
 * guards as useHotkeys: no modifiers, not while typing or with a dialog or
 * popover open.
 */
export function useKeySequence(map: Record<string, () => void>, enabled = true): void {
  const ref = useRef(map)
  useEffect(() => {
    ref.current = map
  })
  useEffect(() => {
    if (!enabled) return
    let first: string | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      if (isTypingTarget(e.target)) return
      if (document.querySelector('[role="dialog"][data-state="open"], [data-radix-popper-content-wrapper]')) return
      const sequences = Object.keys(ref.current)
      if (first) {
        const fn = ref.current[`${first} ${e.key}`]
        first = null
        clearTimeout(timer)
        if (fn) {
          e.preventDefault()
          fn()
        }
        return
      }
      if (sequences.some((s) => s.startsWith(`${e.key} `))) {
        first = e.key
        clearTimeout(timer)
        timer = setTimeout(() => (first = null), 1000)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', onKey)
    }
  }, [enabled])
}
