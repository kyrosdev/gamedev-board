import { useSyncExternalStore } from 'react'

/**
 * Animation preference. 'always' (default) keeps the site's motion even when the
 * system asks for reduced motion; 'system' follows prefers-reduced-motion.
 * The effective result is the `motion-reduce` class on <html>, read by index.css
 * and by lib/motion.ts. index.html applies it before first paint.
 */
export type MotionPref = 'always' | 'system'

const KEY = 'motion'
const query = typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
const listeners = new Set<() => void>()

function read(): MotionPref {
  try {
    return localStorage.getItem(KEY) === 'system' ? 'system' : 'always'
  } catch {
    return 'always'
  }
}

function apply() {
  document.documentElement.classList.toggle('motion-reduce', read() === 'system' && !!query?.matches)
}

// The system setting can change while the page is open.
query?.addEventListener('change', () => {
  apply()
  listeners.forEach((l) => l())
})

export function setMotionPref(next: MotionPref) {
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // Private mode: the choice lasts only for this page.
  }
  apply()
  listeners.forEach((l) => l())
}

export function useMotionPref(): MotionPref {
  return useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, read)
}
