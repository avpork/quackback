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
 * Every label comes from a key the catalog already carries and translates, so
 * this adds no new copy.
 */
import { memo, useRef } from 'react'
import {
  PaperClipIcon,
  PhotoIcon,
  VideoCameraIcon,
  DocumentTextIcon,
} from '@heroicons/react/24/outline'
import { FormattedMessage, useIntl } from 'react-intl'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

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
  /** Sizing/colour classes, so each composer's own button style is kept. */
  className?: string
}

/**
 * The three entries. Kept beside the menu rather than in a shared map: the icons
 * are used nowhere else, and inlining them keeps them out of every other chunk
 * that imports the shared icon module.
 */
const ITEMS: readonly { kind: AttachKind; Icon: typeof PaperClipIcon; id: string; label: string }[] =
  [
    { kind: 'image', Icon: PhotoIcon, id: 'files.family.image', label: 'Image' },
    { kind: 'video', Icon: VideoCameraIcon, id: 'files.family.video', label: 'Video' },
    { kind: 'pdf', Icon: DocumentTextIcon, id: 'files.family.pdf', label: 'PDF' },
  ]

const DEFAULT_CLASS =
  'flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted disabled:opacity-40 transition-colors'

function ComposerAttachMenu({ onFiles, disabled, className }: ComposerAttachMenuProps) {
  const intl = useIntl()
  const inputRef = useRef<HTMLInputElement>(null)
  // Which filter the next picker uses. A ref, not state: the value is read only
  // inside the change handler, and setting it must not re-render the composer.
  const acceptRef = useRef<string>(ACCEPT.image)

  const pick = (kind: AttachKind) => {
    acceptRef.current = ACCEPT[kind]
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
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            className={className ?? DEFAULT_CLASS}
            aria-label={intl.formatMessage({
              id: 'widget.messenger.attach',
              defaultMessage: 'Attach files',
            })}
          >
            <PaperClipIcon className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-44">
          {ITEMS.map(({ kind, Icon, id, label }) => (
            <DropdownMenuItem key={kind} onClick={() => pick(kind)} className="gap-2">
              <Icon className="size-4 shrink-0 text-muted-foreground" />
              <FormattedMessage id={id} defaultMessage={label} />
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}

/**
 * The attach control, memoised.
 *
 * Both composers re-render on every keystroke, and this control is a tree of
 * Base UI primitives: unmemoised, each keystroke re-created and re-rendered the
 * whole tree, which the perf journey measured as roughly ten extra component
 * renders per typing pass on both the admin thread and the widget. Nothing here
 * depends on the draft, so a shallow compare skips those renders — the same
 * reason AgentMessageBubble is memoised. The `onFiles` each composer passes is
 * already stable (useStableCallback in the agent thread).
 */
export const ComposerAttachMenuMemo = memo(ComposerAttachMenu)
