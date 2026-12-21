import { useLayoutEffect, useRef, type RefObject } from 'react'

// Motion helpers on the Web Animations API: no library in the hot path, and
// every animation is compositor-only (transform, opacity, background-color).
// Timing mirrors the CSS tokens in index.css.

export const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)'
/** Mild Back overshoot for settles and pops. */
export const EASE_BACK = 'cubic-bezier(0.34, 1.4, 0.64, 1)'
export const DUR = { fast: 120, base: 180, slow: 240, settle: 280 } as const

/** True when animations are off: the user chose "follow the system" and the system asks for reduced motion (see hooks/useMotionPref.ts). */
export function reducedMotion(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('motion-reduce')
}

/**
 * Brief accent wash after a drop, so the eye finds where the item landed.
 * Same idea as pragmatic-drag-and-drop-flourish's triggerPostMoveFlash, done
 * with our own tokens instead of pulling in @atlaskit/tokens.
 */
export function flashElement(el: Element | null) {
  if (!el || reducedMotion()) return
  const target = (el.firstElementChild as HTMLElement | null) ?? (el as HTMLElement)
  target.animate(
    [
      { boxShadow: '0 0 0 2px var(--accent), var(--shadow-lift)' },
      { boxShadow: '0 0 0 2px transparent, var(--shadow-tile)' },
    ],
    { duration: 700, easing: EASE_OUT },
  )
}

/** Flash the card or list element with this data attribute after React re-renders. */
export function flashAfterRender(attr: 'data-card-id' | 'data-list-id', id: string) {
  requestAnimationFrame(() => requestAnimationFrame(() => flashElement(document.querySelector(`[${attr}="${id}"]`))))
}

// Last known viewport rect of every keyed element, shared across containers so
// a card moved to another list slides over from where it was.
const registry = new Map<string, Map<string, DOMRect>>()

// Containers whose overflow is held while a FLIP runs, with how many runs hold it.
const held = new WeakMap<HTMLElement, number>()

function overflowing(root: HTMLElement) {
  return root.scrollHeight > root.clientHeight || root.scrollWidth > root.clientWidth
}

/**
 * A slide briefly pushes children past the container, which would flash a
 * scrollbar (and narrow the content) for a few frames. Hold overflow hidden
 * while the animations run, but only when the container was not scrolling.
 */
function holdOverflow(root: HTMLElement, runs: Animation[], wasScrolling: boolean) {
  if (!runs.length) return
  const count = held.get(root) ?? 0
  if (!count && wasScrolling) return
  held.set(root, count + 1)
  root.style.overflow = 'hidden'
  void Promise.all(runs.map((a) => a.finished.catch(() => undefined))).then(() => {
    const left = (held.get(root) ?? 1) - 1
    held.set(root, left)
    if (!left) root.style.overflow = ''
  })
}

function rectsFor(attr: string) {
  let m = registry.get(attr)
  if (!m) registry.set(attr, (m = new Map()))
  return m
}

function childrenWith(root: HTMLElement, attr: string): HTMLElement[] {
  return Array.from(root.children).filter((el): el is HTMLElement => el instanceof HTMLElement && el.hasAttribute(attr))
}

/**
 * FLIP for a container of keyed children: when the order or set changes (a
 * drop, a remote move, a new card), each child slides from its old spot with
 * a short Back settle, and children seen for the first time pop in. Direct
 * children carry the key in `attr`. Measuring happens only when `signature`
 * changes, plus a cheap refresh after scrolling so old rects stay true.
 */
export function useFlip(container: RefObject<HTMLElement | null>, attr: string, signature: string) {
  const mounted = useRef(false)

  useLayoutEffect(() => {
    const root = container.current
    if (!root) return
    const known = rectsFor(attr)
    const els = childrenWith(root, attr)
    const animate = mounted.current && !reducedMotion()
    // Read before any animation starts, so the check sees the settled layout.
    const wasScrolling = animate && overflowing(root)
    // Read every rect first, then start the animations: interleaving the two
    // forces a style and layout pass per card (about 12 ms for 26 cards).
    const measured = els.map((el) => {
      const key = el.getAttribute(attr)!
      const now = el.getBoundingClientRect()
      const before = known.get(key)
      known.set(key, now)
      return { el, now, before }
    })
    const runs: Animation[] = []
    for (const { el, now, before } of animate ? measured : []) {
      if (!before) {
        runs.push(
          el.animate(
            [
              { opacity: 0, transform: 'translateY(-4px) scale(0.97)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: DUR.slow, easing: EASE_OUT },
          ),
        )
        continue
      }
      const dx = before.left - now.left
      const dy = before.top - now.top
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
      runs.push(
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
          duration: DUR.settle,
          easing: EASE_BACK,
        }),
      )
    }
    holdOverflow(root, runs, wasScrolling)
    mounted.current = true
  }, [container, attr, signature])

  // Scrolling moves everything without a re-render: refresh the rects.
  useLayoutEffect(() => {
    let frame = 0
    const refresh = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const root = container.current
        if (!root) return
        const known = rectsFor(attr)
        for (const el of childrenWith(root, attr)) {
          if (el.getAnimations().length) continue
          known.set(el.getAttribute(attr)!, el.getBoundingClientRect())
        }
      })
    }
    document.addEventListener('scroll', refresh, { capture: true, passive: true })
    window.addEventListener('resize', refresh)
    return () => {
      document.removeEventListener('scroll', refresh, { capture: true })
      window.removeEventListener('resize', refresh)
      cancelAnimationFrame(frame)
    }
  }, [container, attr])
}
