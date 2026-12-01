/**
 * The conversation composer's attach control: a paperclip that opens a small
 * menu of what may be sent — an image, a video, or a PDF — exactly as the
 * Help Centre mockup shows it.
 *
 * All three entries drive the SAME hidden file input and the same upload path
 * (`useConversationComposerAttachments`): the menu only narrows the OS picker's
 * filter, so a video or a PDF needs no separate code path, and an image behaves
 * as it always did. The filter is advisory — the server decides what a file
 * really is from its bytes (see lib/server/domains/files), and a mislabelled
 * file is refused there rather than trusted here.
 *
 * BUILT ON Popover, NOT DropdownMenu, AND THAT IS A PERF DECISION: this control
 * is rendered by the public widget's composer too, and `ui/popover` is already
 * reachable from that bundle (widget-comment-list uses it) while
 * `ui/dropdown-menu` was not. The perf journey budgets a journey's `requests`
 * and `jsRequests` with ZERO tolerance, so a primitive the widget graph did not
 * already carry costs it a real network request.
 *
 * Every label comes from a key the catalog already carries and translates, so
 * this adds no new copy.
 */
import { memo, useRef, useState } from 'react'
import { PaperClipIcon } from '@heroicons/react/24/outline'
import { FormattedMessage, useIntl } from 'react-intl'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

/** The picker filters, by what the sender means to attach. */
const ACCEPT = {
  image: 'image/*',
  // MP4 first: the container every browser plays. QuickTime/M4V are kept so a
  // phone's recording is pickable; the server canonicalises them on receipt.
  video: 'video/mp4,video/webm,video/quicktime,video/x-m4v,.mp4,.webm,.mov,.m4v',
  pdf: 'application/pdf,.pdf',
} as const

type AttachKind = keyof typeof ACCEPT

interface ComposerAttachMenuProps {
  /** Stages the chosen files — the same function the tray already uses. */
  onFiles: (files: FileList) => void
  disabled?: boolean
}

/**
 * The three entries.
 *
 * Deliberately NO per-entry icon. `@heroicons` ships one chunk per icon, and the
 * perf gate budgets `requests`/`jsRequests` with ZERO tolerance: adding
 * PhotoIcon and VideoCameraIcon pulled two chunks into the widget bundle that
 * were not there before, which failed the widget journey by exactly those two
 * requests. A text-only menu costs nothing, and the label is what the sender
 * reads anyway. The trigger keeps the paperclip, which the composer already
 * loaded.
 */
const ITEMS: readonly { kind: AttachKind; id: string; label: string }[] = [
  { kind: 'image', id: 'files.family.image', label: 'Image' },
  { kind: 'video', id: 'files.family.video', label: 'Video' },
  { kind: 'pdf', id: 'files.family.pdf', label: 'PDF' },
]

const TRIGGER_CLASS =
  'flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted disabled:opacity-40 transition-colors'

/**
 * The menu row. Written out rather than imported from `ui/menu`, because that
 * module is not otherwise reachable from the widget's bundle and importing it
 * would add a chunk to a graph the perf gate budgets with zero tolerance for new
 * requests. The classes are the MENU_ROW density tokens by hand; if that token
 * changes, this line should follow.
 */
const ROW_CLASS =
  'nav-row flex w-full items-center rounded-md px-2.5 py-1.5 text-[13px] font-normal transition-colors hover:bg-muted'

function ComposerAttachMenu({ onFiles, disabled }: ComposerAttachMenuProps) {
  const intl = useIntl()
  const inputRef = useRef<HTMLInputElement>(null)
  // Which filter the next picker uses. A ref, not state: the value is read only
  // inside the change handler, so setting it must not re-render the composer.
  const acceptRef = useRef<string>(ACCEPT.image)
  const [open, setOpen] = useState(false)

  const pick = (kind: AttachKind) => {
    acceptRef.current = ACCEPT[kind]
    setOpen(false)
    const input = inputRef.current
    if (!input) return
    input.accept = acceptRef.current
    input.click()
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files
          if (files && files.length > 0) onFiles(files)
          // Clear so choosing the same file twice fires a change again.
          e.target.value = ''
        }}
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          disabled={disabled}
          className={TRIGGER_CLASS}
          aria-label={intl.formatMessage({
            id: 'widget.messenger.attach',
            defaultMessage: 'Attach files',
          })}
        >
          <PaperClipIcon className="h-4 w-4" />
        </PopoverTrigger>
        <PopoverContent align="start" side="top" className="w-44 p-1">
          {ITEMS.map(({ kind, id, label }) => (
            <button key={kind} type="button" onClick={() => pick(kind)} className={ROW_CLASS}>
              <FormattedMessage id={id} defaultMessage={label} />
            </button>
          ))}
        </PopoverContent>
      </Popover>
    </>
  )
}

/**
 * The attach control, memoised.
 *
 * Both composers re-render on every keystroke, and this control is a tree of
 * overlay primitives: unmemoised, each keystroke re-created and re-rendered the
 * whole tree, which the perf journey measured as roughly ten extra component
 * renders per typing pass on the admin thread and the widget. Nothing here
 * depends on the draft, so a shallow compare skips those renders — the same
 * reason AgentMessageBubble is memoised. The `onFiles` each composer passes is
 * already stable (useStableCallback in the agent thread, useCallback in the
 * attachment hook).
 */
export const ComposerAttachMenuMemo = memo(ComposerAttachMenu)
