/**
 * Reloading the page when a dynamically imported chunk belongs to an older build.
 *
 * THE PROBLEM THIS SOLVES, seen live. Client chunks carry a content hash
 * (`file-viewer-Df-138zm.js`). After a deploy the image no longer contains the previous hashes, so a
 * browser that still has the old page open asks for a chunk that no longer exists. The dynamic import
 * rejects, the route error boundary catches it, and the person sees the generic
 * "Something went wrong - An unexpected error occurred" page - while everything else on the screen,
 * including the image they clicked, is perfectly fine. Reloading the page fixes it, which is exactly why
 * it is worth doing automatically: nothing on that error page tells the person that a refresh is all it
 * needs.
 *
 * WHY THE EXISTING MECHANISM DID NOT COVER IT. `lib/client/server-fn-fetch.ts` already reloads for a
 * stale build, but only when a SERVER FUNCTION call returns the `x-stale-build` header. A lazy chunk
 * import never goes through that path - it is a plain module fetch - so a stale chunk failed with no
 * recovery at all. This covers the other half of the same problem.
 *
 * NOT A RELOAD LOOP. `reloadForNewBuild` is reused rather than reimplemented, so the cooldown and the
 * session marker are shared with the server-function path: several failures reload once, and if a cache
 * keeps serving the old page the page stops reloading and leaves the error visible.
 */
import { reloadForNewBuild } from './server-fn-fetch'

/**
 * Whether an error looks like a failed dynamic import of a chunk from another build.
 *
 * The wording comes from the browser, so the check is deliberately loose: each engine phrases it
 * differently ("Failed to fetch dynamically imported module", "error loading dynamically imported
 * module", "Importing a module script failed"), and a minified build can reduce it further. What they
 * share is a module failing to import, which is what is matched. A rejection from ordinary application
 * code does not match, so it is not reloaded on.
 */
export function isStaleChunkError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const message = error.message ?? ''
  return (
    /failed to fetch dynamically imported module/i.test(message) ||
    /error loading dynamically imported module/i.test(message) ||
    /importing a module script failed/i.test(message) ||
    /loading chunk \S+ failed/i.test(message)
  )
}

let installed = false

/**
 * Install the recovery. Idempotent, so calling it twice is harmless.
 *
 * `target` is resolved INSIDE the function rather than as a default parameter. A default would be
 * evaluated when the module is imported, and this module is reachable from the client entry, so on the
 * server it would touch `window` at import time and throw. Passing it in also gives the tests a plain
 * object to observe.
 *
 * Returns a disposer, which the tests use and which production never needs.
 */
export function installStaleChunkRecovery(target?: Window): () => void {
  const win = target ?? (typeof window === 'undefined' ? null : window)
  // Nothing to recover where there is no browser: a server render cannot be stale, and a reload is a
  // browser action.
  if (!win || installed) return () => {}
  installed = true

  // Vite's own signal: it fires when a preloaded module fails to load, and it is the earliest, most
  // reliable notice that a chunk belongs to another build. `preventDefault` keeps Vite from also
  // throwing, so the recovery happens once and quietly.
  const onPreloadError = (event: Event) => {
    event.preventDefault?.()
    reloadForNewBuild()
  }

  // Some paths reject the import without a Vite event, so unhandled rejections are watched as well.
  // Only a chunk-shaped error reloads; an ordinary application failure must not refresh the page.
  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    if (isStaleChunkError(event.reason)) reloadForNewBuild()
  }

  win.addEventListener('vite:preloadError', onPreloadError)
  win.addEventListener('unhandledrejection', onUnhandledRejection as EventListener)

  return () => {
    installed = false
    win.removeEventListener('vite:preloadError', onPreloadError)
    win.removeEventListener('unhandledrejection', onUnhandledRejection as EventListener)
  }
}

/** Test-only: clear the install latch between cases. */
export function __resetStaleChunkRecovery(): void {
  installed = false
}
