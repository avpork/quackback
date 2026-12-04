import { useCallback, useRef } from 'react'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import type { UploadedFile } from '@/lib/shared/conversation/types'

/**
 * Attach a file to a SUGGESTION (CT-503) - the path a PDF takes.
 *
 * WHY IT LIVES IN THIS MODULE, AND WHY IT DOES NOT REUSE THE PROJECT'S UPLOAD HELPERS: this
 * project splits client code by USAGE (`vite.config.ts`: "NO manualChunks pinning -
 * deliberately"), so a module reaches a bundle only if something in it already needed that
 * module. Every helper that would have done this job - `lib/client/files/upload-file`,
 * `hooks/use-file-upload`, `client/error-notice` - is NOT reachable from the admin feedback
 * pages or the public composer, so importing one there made the bundler emit a NEW chunk those
 * pages had to fetch. The perf gate budgets `requests`/`jsRequests` with almost no tolerance
 * and caught exactly that, on four journeys in one run:
 *
 *   ui:admin-inbox-load   requests 223 (ceiling 222)
 *   ui:admin-open-post    requests  76 (ceiling  74)
 *   ui:widget-load        jsKB 763 (ceiling 747.9), requests 168 (167)
 *   ui:widget-embed       requests  69 (ceiling  67)
 *
 * This module is imported by exactly the three surfaces that attach a file, and nothing else,
 * so a hook here adds no module to any graph. It imports nothing at runtime either: `fetch` is
 * built in and `UploadedFile` is a type, erased before a bundle exists.
 *
 * WHAT IS GIVEN UP, honestly: the shared helper's upload-progress reporting and its mapping of
 * a proxy's HTML 413 to a friendly message. Neither is needed - one file is uploaded at a time
 * and the caller reports a failure - and the size cap is checked by the caller BEFORE the
 * request, so an oversized file never reaches the network.
 *
 * THE ENDPOINT DEPENDS ON WHO IS POSTING and is passed in: an admin session posts through
 * `/api/upload/file`, a portal visitor through `/api/portal/files`, which applies the visitor's
 * own rate limit and blocked-person rules. Each route rejects the other identity, so the caller
 * states the identity it already has rather than the hook guessing.
 *
 * Returns `null` on failure; the caller decides how its own surface reports that.
 */
export function usePostFileUpload(
  endpoint: '/api/upload/file' | '/api/portal/files'
): (file: File) => Promise<UploadedFile | null> {
  return useCallback(
    async (file: File): Promise<UploadedFile | null> => {
      try {
        const response = await fetch(`${endpoint}?name=${encodeURIComponent(file.name)}`, {
          method: 'POST',
          // The server decides the real type from the bytes; this only passes on what the
          // browser believes, which the route records as `declaredType`.
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          body: file,
        })
        if (!response.ok) return null
        const uploaded = (await response.json()) as Partial<UploadedFile>
        // The file's identity must come from the SERVER: only it knows the id the document
        // carries for the read-time token rewrite and the ownership check.
        if (!uploaded.fileId || !uploaded.url) return null
        return uploaded as UploadedFile
      } catch {
        // To the reader a network failure is indistinguishable from a refusal, and the caller
        // shows one message either way.
        return null
      }
    },
    [endpoint]
  )
}

/**
 * The paperclip, drawn inline rather than imported from `@heroicons`.
 *
 * WHY: the perf gate budgets `requests` and `jsRequests` with ZERO tolerance, and
 * `@heroicons` ships one chunk per icon. `composer-attach-menu.tsx` documents the same
 * trap from the other direction — importing an icon for each attach entry pulled chunks
 * into the widget bundle and failed its journey by exactly those requests. An SVG path
 * costs nothing, and the paperclip is one path.
 *
 * The path is Heroicons' own (MIT, the dependency the project already ships), so the
 * affordance looks exactly like the paperclip used elsewhere in the product.
 */
function PaperClipGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      aria-hidden="true"
      className={className}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M18.375 12.739l-7.693 7.693a4.5 4.5 0 01-6.364-6.364l10.94-10.94A3 3 0 1119.5 7.372L8.552 18.32m.009-.01l-.01.01m5.699-9.941l-7.81 7.81a1.5 1.5 0 002.112 2.13"
      />
    </svg>
  )
}

export interface AttachFileButtonProps {
  /** Receives the chosen file. The caller decides what to do with it. */
  onFile: (file: File) => void | Promise<void>
  disabled?: boolean
  /**
   * OS picker filter.
   *
   * CT-503: defaults to `image/*,video/*,.pdf` - the three kinds a suggestion document can
   * hold. The filter is ADVISORY (a user can switch the picker to "All files" and the server
   * decides from the bytes what a file really is), so this narrows the common case rather
   * than enforcing anything.
   */
  accept?: string
  className?: string
}

/**
 * The "attach a file" affordance the Help Centre mock shows under the description field.
 *
 * It is a BUTTON, not a caption: the task's mock draws it as an action, and a control that
 * looks pressable but does nothing is worse than no control. The picker is a real
 * `<input type="file">`, so the browser's own keyboard and screen-reader behaviour applies
 * without re-implementing it.
 *
 * ONE FILE PER PRESS, matching the editor's insert path (a dropped file inserts one node).
 * A multi-file tray would be a different feature with its own pending/error states.
 */
export function AttachFileButton({
  onFile,
  disabled,
  accept = 'image/*,video/*,.pdf',
  className,
}: AttachFileButtonProps) {
  const intl = useOptionalIntl()
  const inputRef = useRef<HTMLInputElement>(null)
  const label = intl.formatMessage({ id: 'common.attachFile', defaultMessage: 'Attach file' })

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        className={
          className ??
          'inline-flex items-center gap-2 rounded-md px-1 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40'
        }
      >
        <PaperClipGlyph className="size-4 shrink-0" />
        <span>{label}</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          // Clear the value BEFORE awaiting the upload, so picking the same file twice in
          // a row still fires a change event.
          event.target.value = ''
          if (file) void onFile(file)
        }}
      />
    </>
  )
}
