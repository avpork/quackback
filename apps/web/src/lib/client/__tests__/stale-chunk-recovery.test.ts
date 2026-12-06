// @vitest-environment happy-dom
/**
 * The stale-chunk recovery, tested against the exact failure seen live.
 *
 * The bug this prevents: an admin clicked an image in a support thread, the viewer is a LAZY chunk, the
 * page had been open since before a deploy, the chunk's hash no longer existed, and the only thing shown
 * was the generic "Something went wrong" page. Reloading fixed it - so the reload is what is tested here.
 *
 * The environment directive matters: this file exercises a browser API - `sessionStorage`, through
 * `reloadForNewBuild` - and the suite's default environment is node, where it does not exist. The
 * sibling test that also touches it opens with the same directive.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  installStaleChunkRecovery,
  isStaleChunkError,
  __resetStaleChunkRecovery,
} from '../stale-chunk-recovery'

let reload: ReturnType<typeof vi.fn>

beforeEach(() => {
  __resetStaleChunkRecovery()
  sessionStorage.clear()
  reload = vi.fn()
  // jsdom does not implement navigation: only the call is asserted, never the reload itself.
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...window.location, reload },
  })
})

afterEach(() => {
  __resetStaleChunkRecovery()
})

describe('isStaleChunkError', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://app.example/assets/file-viewer-abc123.js',
    'error loading dynamically imported module',
    'Importing a module script failed.',
    'Loading chunk 42 failed.',
  ])('recognises the browser wordings a missing chunk produces: %s', (message) => {
    expect(isStaleChunkError(new Error(message))).toBe(true)
  })

  it.each([
    'Network request failed',
    'Cannot read properties of undefined',
    'The operation was aborted',
  ])('does NOT treat an ordinary failure as a stale chunk: %s', (message) => {
    // This matters: reloading on application errors would loop and would hide real bugs.
    expect(isStaleChunkError(new Error(message))).toBe(false)
  })

  it('ignores a non-Error rejection', () => {
    expect(isStaleChunkError('some string')).toBe(false)
    expect(isStaleChunkError(undefined)).toBe(false)
  })
})

describe('installStaleChunkRecovery', () => {
  it('reloads when Vite reports a failed preload - the exact live failure', () => {
    installStaleChunkRecovery(window)

    const event = new Event('vite:preloadError', { cancelable: true })
    window.dispatchEvent(event)

    expect(reload).toHaveBeenCalledTimes(1)
    // Vite must not also throw, or the error page appears despite the recovery.
    expect(event.defaultPrevented).toBe(true)
  })

  it('reloads when a chunk import rejects without a Vite event', () => {
    installStaleChunkRecovery(window)

    const event = new Event('unhandledrejection') as Event & { reason?: unknown }
    event.reason = new Error(
      'Failed to fetch dynamically imported module: /assets/file-viewer-x.js'
    )
    window.dispatchEvent(event)

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does NOT reload for an unrelated rejection', () => {
    installStaleChunkRecovery(window)

    const event = new Event('unhandledrejection') as Event & { reason?: unknown }
    event.reason = new Error('Cannot read properties of undefined (reading id)')
    window.dispatchEvent(event)

    expect(reload).not.toHaveBeenCalled()
  })

  it('reloads ONCE when several chunks fail together', () => {
    installStaleChunkRecovery(window)

    // A page load can fail several lazy imports at once; one reload is enough for all of them.
    window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }))
    window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }))
    window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }))

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload again for a while, so a cache still serving the old page cannot loop', () => {
    installStaleChunkRecovery(window)

    window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }))
    expect(reload).toHaveBeenCalledTimes(1)

    // Uninstall and reinstall, standing in for a second page load within the cooldown window.
    __resetStaleChunkRecovery()
    installStaleChunkRecovery(window)
    window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }))

    // Still one: the shared marker from server-fn-fetch suppressed the second reload.
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('is idempotent, so installing twice does not double-handle', () => {
    const disposeA = installStaleChunkRecovery(window)
    const disposeB = installStaleChunkRecovery(window)

    window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }))

    expect(reload).toHaveBeenCalledTimes(1)
    disposeA()
    disposeB()
  })
})
