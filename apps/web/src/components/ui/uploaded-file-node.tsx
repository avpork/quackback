/**
 * A file attached to a SUGGESTION, as a TipTap block node (CT-503).
 *
 * WHY A NODE RATHER THAN A LINK IN THE TEXT: a suggestion is stored as TipTap JSON
 * (`posts.content_json`) and rendered from that JSON, so anything the reader must see has to
 * exist as a node the renderer understands. A bare URL typed into the body would be plain
 * text: it would not survive the HTML allowlist, it would carry no file identity for the
 * server to authorise, and nothing would stop it pointing at another workspace's object.
 *
 * THE WHOLE ATTACHMENT IS STORED IN `attrs`, NOT JUST A URL. The read link for a `files/…`
 * object EXPIRES (30 days, `hasExpiringReadToken`), so a URL saved in the document would work
 * today and 404 next month. Storing the identity (`fileId`, name, type, size) lets
 * `withCurrentStorageReadTokens` mint a fresh link on every read - the same mechanism the
 * conversation attachments already rely on - and lets the server check that the file really
 * belongs to the post being read.
 *
 * `src` IS still stored, because a surface that renders the stored document without the
 * server's read-time rewrite (an export, a test) still has to show something. It is the
 * value the upload returned, and the rewrite replaces it where it can.
 */
import { Node, mergeAttributes } from '@tiptap/core'
import { ReactNodeViewRenderer, NodeViewWrapper } from '@tiptap/react'
// `useOptionalIntl`, not `useIntl`: the editor mounts in contexts without an IntlProvider
// (unit tests, some shells), and `uploaded-video-node.tsx` follows the same rule.
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

/**
 * The badge text for a file, derived from its NAME and the family the server recorded.
 *
 * WHY NOT `badgeLabel` FROM `lib/shared/files/file-types`: that module is 13.6 KB and carries
 * the whole file-type registry. This node is registered in EVERY editor, so importing it put
 * `file-types` into the WIDGET bundle and failed the perf gate
 * (`ui:widget-load jsKB=763 over its ceiling of 747.9`, plus one extra request on three
 * journeys). A badge is four letters; the registry is not worth a request on the public
 * widget. `FAMILY_BADGE` mirrors the same labels `file-types.ts` uses, so a file reads the
 * same here as on the conversation surfaces.
 */
const FAMILY_BADGE: Record<string, string> = {
  image: 'IMG',
  video: 'VID',
  audio: 'AUD',
  pdf: 'PDF',
  document: 'DOC',
  spreadsheet: 'XLS',
  presentation: 'PPT',
  csv: 'CSV',
  text: 'TXT',
  code: 'CODE',
  archive: 'ZIP',
  other: 'FILE',
}

function badgeForFile(name: string, family: string): string {
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
  if (ext && ext.length <= 4 && /^[a-z0-9]+$/.test(ext)) return ext.toUpperCase()
  return FAMILY_BADGE[family] ?? FAMILY_BADGE.other!
}

/** What a stored attachment node carries. Kept flat: TipTap attrs must be JSON scalars. */
export interface FileAttachmentAttrs {
  src: string | null
  fileId: string | null
  name: string
  contentType: string
  size: number
  family: string
}

/**
 * The card the reader sees. An ANCHOR, not a script-driven viewer: the editor mounts inside
 * composers (the suggestion form, the admin dialog) where no file-viewer provider exists, and
 * a download link works in every one of them, including with JavaScript still loading.
 *
 * `download` is deliberately absent: a PDF opens in the browser's own viewer, which is what a
 * reader wants, and `download` would force a save dialog instead.
 */
function FileAttachmentView({ node }: { node: { attrs: FileAttachmentAttrs } }) {
  const intl = useOptionalIntl()
  const attrs = node.attrs as FileAttachmentAttrs
  const src = typeof attrs.src === 'string' ? attrs.src : ''
  const label = badgeForFile(attrs.name ?? '', attrs.family ?? 'other')

  return (
    <NodeViewWrapper className="not-prose my-4">
      <a
        href={src || undefined}
        target="_blank"
        rel="noopener noreferrer"
        data-quackback-file="1"
        data-file-id={attrs.fileId ?? undefined}
        data-family={attrs.family}
        aria-label={intl.formatMessage(
          { id: 'files.card.open', defaultMessage: 'Open {name}' },
          { name: attrs.name }
        )}
        className="flex max-w-[420px] items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 no-underline transition-colors hover:bg-muted/50"
      >
        {/* The badge is text, not an icon: @heroicons ships one chunk per icon and the perf
            gate budgets requests with no tolerance (see composer-attach-menu.tsx).
            11px is the design system's floor for production text (no-sub-11px-text); a badge
            is not an exception to that rule. */}
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-[11px] font-semibold uppercase text-muted-foreground"
        >
          {label}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">{attrs.name}</span>
          <span className="block text-xs text-muted-foreground">
            {intl.formatMessage(
              { id: 'files.card.attachHint', defaultMessage: 'Attached file. Click to open.' },
              {}
            )}
          </span>
        </span>
      </a>
    </NodeViewWrapper>
  )
}

/**
 * The node itself.
 *
 * NO CUSTOM COMMAND, matching `uploaded-video-node.tsx`: insertion goes through TipTap's own
 * `insertContent({ type: 'fileAttachment', attrs })`, which is what the editor's media path
 * already uses for a video. A `declare module` command would add a typed surface nothing else
 * in the codebase needs, and an unused one is a maintenance cost with no reader.
 */
export const FileAttachment = Node.create({
  name: 'fileAttachment',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      src: { default: null },
      fileId: { default: null },
      name: { default: '' },
      contentType: { default: 'application/octet-stream' },
      size: { default: 0 },
      family: { default: 'other' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'a[data-quackback-file]',
        getAttrs: (element) => {
          const el = element as HTMLElement
          return {
            src: el.getAttribute('href'),
            fileId: el.getAttribute('data-file-id'),
            name: el.getAttribute('data-name') ?? el.textContent?.trim() ?? '',
            contentType: el.getAttribute('data-content-type') ?? 'application/octet-stream',
            size: Number(el.getAttribute('data-size') ?? 0),
            family: el.getAttribute('data-family') ?? 'other',
          }
        },
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    // The display surfaces build their own HTML (`generateContentHTML`); this is the editor's
    // own serializer, and it keeps the same data-* contract so a round trip is lossless.
    return [
      'a',
      mergeAttributes(
        {
          'data-quackback-file': '1',
          'data-file-id': HTMLAttributes.fileId,
          'data-family': HTMLAttributes.family,
          'data-name': HTMLAttributes.name,
          'data-content-type': HTMLAttributes.contentType,
          'data-size': String(HTMLAttributes.size ?? 0),
          href: HTMLAttributes.src ?? undefined,
          target: '_blank',
          rel: 'noopener noreferrer',
          class: 'quackback-file-attachment',
        },
        {}
      ),
      String(HTMLAttributes.name ?? ''),
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(FileAttachmentView)
  },
})
