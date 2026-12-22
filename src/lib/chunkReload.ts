// After a deploy, GitHub Pages serves only the new build: a tab still running
// the old one gets 404 for its lazy chunks (the card modal), and React drops
// the whole page. Reloading picks up the new build. One reload per 30 s at
// most, so a broken deploy or a stale CDN copy cannot loop forever.

const KEY = 'chunk-reload-at'
const MIN_GAP_MS = 30_000
// Set once a reload is under way, so the error boundary keeps showing "updating".
let pending = false

/** True for the errors a missing or unreachable build file gives. */
export function isChunkError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err)
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported|Unable to preload CSS|not a valid JavaScript MIME type|ChunkLoadError/i.test(msg)
}

/** Reloads the page unless it already did in the last 30 s. Returns whether it reloads. */
export function reloadForNewVersion(): boolean {
  if (pending) return true
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0)
    if (Date.now() - last < MIN_GAP_MS) return false
    sessionStorage.setItem(KEY, String(Date.now()))
  } catch {
    // No sessionStorage (blocked site data): no way to count reloads, so the
    // error screen's Reload button is the way out instead of a reload loop.
    return false
  }
  pending = true
  window.location.reload()
  return true
}

/**
 * Vite fires vite:preloadError when a lazy chunk fails to load. The error
 * still reaches the component (the ErrorBoundary shows "updating" meanwhile).
 */
export function installChunkReload(): void {
  window.addEventListener('vite:preloadError', () => {
    reloadForNewVersion()
  })
}
