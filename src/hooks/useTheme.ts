import { useCallback, useSyncExternalStore } from 'react'

type Theme = 'dark' | 'light'

function read(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}

const listeners = new Set<() => void>()

export function useTheme(): [Theme, () => void] {
  const theme = useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    read,
  )
  const toggle = useCallback(() => {
    const next: Theme = read() === 'dark' ? 'light' : 'dark'
    const root = document.documentElement
    // Swap every color at once instead of letting each transition on its own.
    root.classList.add('theme-switching')
    root.classList.toggle('dark', next === 'dark')
    // Force a style flush with transitions off, then turn them back on.
    void root.offsetHeight
    root.classList.remove('theme-switching')
    try {
      localStorage.setItem('theme', next)
    } catch {
      // Private mode: theme just will not persist.
    }
    listeners.forEach((l) => l())
  }, [])
  return [theme, toggle]
}
