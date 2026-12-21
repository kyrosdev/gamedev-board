import { useSyncExternalStore } from 'react'
import { pt } from './pt'
import { en } from './en'

// Runtime language switch. Every UI string lives in the typed dictionaries
// (pt/*.ts is the source of truth; en/*.ts must match its shape).

export type Lang = 'pt-BR' | 'en'
export type Dict = typeof pt

export const LANGS: { code: Lang; label: string }[] = [
  { code: 'pt-BR', label: 'Português' },
  { code: 'en', label: 'English' },
]

const DICTS: Record<Lang, Dict> = { 'pt-BR': pt, en }
const STORAGE_KEY = 'lang'

function initial(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'pt-BR' || saved === 'en') return saved
  } catch {
    // Private mode: fall back to the default.
  }
  return 'pt-BR'
}

let current: Lang = initial()
document.documentElement.lang = current
const listeners = new Set<() => void>()

export function getLang(): Lang {
  return current
}

export function setLang(next: Lang): void {
  if (next === current) return
  current = next
  document.documentElement.lang = next
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // Not persisted in private mode.
  }
  listeners.forEach((l) => l())
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang)
}

/** Strings for the current language (re-renders on switch). */
export function useT(): Dict {
  return DICTS[useLang()]
}

/** Strings outside React (helpers called during render, toasts). */
export function tr(): Dict {
  return DICTS[current]
}
