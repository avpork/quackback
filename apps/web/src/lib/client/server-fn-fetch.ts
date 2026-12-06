import { UNEXPECTED_ERROR_MESSAGE } from '@/lib/shared/error-reference'
import { STALE_BUILD_HEADER, STALE_BUILD_MESSAGE } from '@/lib/shared/stale-build'

/**
 * The fetch every server function call in the browser goes through
 * (registered in start.ts).
 *
 * A server function answers in the framework's own format, marked by a header,
 * whether it returned or threw. A 5xx without that mark is not an answer from
 * the function at all: a proxy answered while the app was restarting, or the
 * server failed before reaching the function. The framework hands such a JSON
 * body to the caller as if it were the result, so the call resolves with
 * something like `{ status: 500 }` and the screen breaks later. Fail the call
 * here instead, with the plain sentence every toast and inline error already
 * knows how to show.
 *
 * A call this page's build makes to a function the server no longer has is
 * answered as a stale build (see lib/shared/stale-build.ts): the page reloads
 * once to pick up the new build, and the call fails either way.
 */
export async function serverFnFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const response = await fetch(input, init)
  if (response.headers.get(STALE_BUILD_HEADER)) {
    reloadForNewBuild()
    throw new Error(STALE_BUILD_MESSAGE)
  }
  if (
    response.status >= 500 &&
    !response.headers.get('x-tss-serialized') &&
    response.headers.get('x-tss-raw') !== 'true'
  ) {
    throw new Error(UNEXPECTED_ERROR_MESSAGE)
  }
  return response
}

const RELOAD_KEY = 'qb-stale-build-reload'
// A reload that did not cure it (a cache still serving the old build) must not
// turn into a loop; after this long a later update may reload again.
const RELOAD_COOLDOWN_MS = 5 * 60 * 1000

/**
 * Reload the page unless this tab already did so recently. The marker is
 * written before reloading, so calls failing together reload once. Without
 * storage there is no way to remember the reload across it, so the page does
 * not reload and the call's error is shown instead.
 */
export function reloadForNewBuild(now = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY))
    if (last && now - last < RELOAD_COOLDOWN_MS) return false
    sessionStorage.setItem(RELOAD_KEY, String(now))
  } catch {
    return false
  }
  window.location.reload()
  return true
}

/**
 * Whether an error is a chunk from another build failing to import.
 *
 * The wording comes from the browser, so the match is loose: engines say "Failed to fetch dynamically
 * imported module", "error loading dynamically imported module", "Importing a module script failed",
 * and a chunk that 404s can surface as "Loading chunk N failed". What they share is a module failing to
 * import, which is what is matched. An ordinary application failure does not match, so nothing reloads
 * on it.
 *
 * This duplicates no server-side logic: `describe-error.ts` recognises the same browser wording for the
 * notice a failed CALL shows, while this covers the file that never got loaded at all - a lazy chunk,
 * which goes through no server function and so never sees that notice.
 */
export function isStaleChunkError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const message = error.message ?? ''
  return (
    /dynamically imported module/i.test(message) ||
    /importing a module script failed/i.test(message) ||
    /loading chunk \S+ failed/i.test(message)
  )
}

// Vite reports a module it could not preload, and the framework's loader rejects the import in the paths
// that produce no such event. Both are handled so the recovery does not depend on which fires first.
//
// THE FAILURE THIS PREVENTS, seen live: an admin clicked an image in a support thread, the file viewer is
// a LAZY chunk whose name carries a content hash, the page had been open since before a deploy, the hash
// no longer existed, and the only thing shown was the generic error page - while the image itself served
// fine. Reloading fixed it, which is exactly why it is worth doing automatically: nothing on that page
// tells the person that a refresh is all it needs.
//
// Registered at module scope so the handler is in place before any lazy chunk can be requested, and
// guarded because this module is reachable from the entry on the server too.
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    // Keeps Vite from also throwing, so the recovery happens once and quietly.
    event.preventDefault()
    reloadForNewBuild()
  })
  window.addEventListener('unhandledrejection', (event) => {
    // Only a chunk-shaped rejection reloads; an ordinary failure must not refresh the page.
    if (isStaleChunkError(event.reason)) reloadForNewBuild()
  })
}
