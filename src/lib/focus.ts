import { useCallback, useSyncExternalStore } from 'react'
import type { Release } from './types'

// Update focus: per workspace, which game update the boards show.
//   'all'      every card (no focus)
//   'none'     backlog: only cards without an update
//   <uuid>     only cards of that update
// Saved in localStorage per workspace, shared by every component through one
// store, so the selector, the boards and quick add stay in sync.

export type ReleaseFocus = 'all' | 'none' | (string & {})

export interface ReleaseFocusState {
  focus: ReleaseFocus
  /** true: cards outside the focus stay visible but dimmed; false: hidden. */
  dim: boolean
}

const DEFAULT: ReleaseFocusState = { focus: 'all', dim: false }
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const storageKey = (wsId: string) => `releaseFocus:${wsId}`
const cache = new Map<string, ReleaseFocusState>()
const listeners = new Set<() => void>()

function isFocus(v: unknown): v is ReleaseFocus {
  return v === 'all' || v === 'none' || (typeof v === 'string' && UUID_RE.test(v))
}

function read(wsId: string): ReleaseFocusState {
  const hit = cache.get(wsId)
  if (hit) return hit
  let state = DEFAULT
  try {
    const raw = localStorage.getItem(storageKey(wsId))
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ReleaseFocusState>
      state = { focus: isFocus(parsed.focus) ? parsed.focus : 'all', dim: parsed.dim === true }
    }
  } catch {
    // Private mode or bad JSON: no focus.
  }
  cache.set(wsId, state)
  return state
}

/** Current focus of a workspace (outside React, e.g. in event handlers). */
export function getReleaseFocus(wsId: string): ReleaseFocusState {
  return read(wsId)
}

/** Changes the focus and/or dim mode of a workspace and saves it. */
export function setReleaseFocus(wsId: string, patch: Partial<ReleaseFocusState>): void {
  const prev = read(wsId)
  const next: ReleaseFocusState = {
    focus: patch.focus !== undefined && isFocus(patch.focus) ? patch.focus : prev.focus,
    dim: patch.dim ?? prev.dim,
  }
  if (next.focus === prev.focus && next.dim === prev.dim) return
  cache.set(wsId, next)
  try {
    localStorage.setItem(storageKey(wsId), JSON.stringify(next))
  } catch {
    // Not persisted in private mode.
  }
  listeners.forEach((l) => l())
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  // Another tab changed a focus: drop the cache and re-read.
  const onStorage = (e: StorageEvent) => {
    if (e.key?.startsWith('releaseFocus:')) {
      cache.delete(e.key.slice('releaseFocus:'.length))
      cb()
    }
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(cb)
    window.removeEventListener('storage', onStorage)
  }
}

/**
 * Focus of a workspace, live. With no workspace yet (still loading) it
 * returns the default ('all', not dimmed) and the setters do nothing.
 */
export function useReleaseFocus(wsId: string | undefined) {
  const state = useSyncExternalStore(subscribe, () => (wsId ? read(wsId) : DEFAULT))
  const setFocus = useCallback(
    (focus: ReleaseFocus) => {
      if (wsId) setReleaseFocus(wsId, { focus })
    },
    [wsId],
  )
  const setDim = useCallback(
    (dim: boolean) => {
      if (wsId) setReleaseFocus(wsId, { dim })
    },
    [wsId],
  )
  return { focus: state.focus, dim: state.dim, setFocus, setDim }
}

/**
 * The saved focus, or 'all' when it points at an update that no longer
 * exists (deleted, or from another workspace). Call with the loaded
 * releases of the workspace; while they load, the saved value is kept.
 */
export function resolveReleaseFocus(focus: ReleaseFocus, releases: Pick<Release, 'id'>[] | undefined): ReleaseFocus {
  if (focus === 'all' || focus === 'none' || !releases) return focus
  return releases.some((r) => r.id === focus) ? focus : 'all'
}

/** True when a card with this release_id is inside the focus. */
export function matchesReleaseFocus(releaseId: string | null, focus: ReleaseFocus): boolean {
  if (focus === 'all') return true
  if (focus === 'none') return releaseId === null
  return releaseId === focus
}

/** release_id for a card created while this focus is active (quick add). */
export function releaseForNewCard(focus: ReleaseFocus): string | null {
  return focus === 'all' || focus === 'none' ? null : focus
}

/** Token for the "r" part of the board URL filter (?f=...): '' means all. */
export function encodeFocusToken(focus: ReleaseFocus): string {
  return focus === 'all' ? '' : focus
}

/** Parses the "r" token of the board URL filter; null when missing or invalid. */
export function decodeFocusToken(token: string | null | undefined): ReleaseFocus | null {
  if (!token) return null
  return isFocus(token) ? token : null
}
