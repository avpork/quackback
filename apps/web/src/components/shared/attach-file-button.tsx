import { useRef } from 'react'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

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
