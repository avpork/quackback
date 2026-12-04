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
 * NO REACT NODE VIEW, AND THAT IS A PERF DECISION. This module is loaded by EVERY editor
 * (registration is unconditional - see rich-text-editor.tsx), and the editor is part of the
 * widget's bundle, where the perf gate budgets `requests` and `jsKB` with almost no tolerance.
 * A `ReactNodeViewRenderer` would pull `@tiptap/react`'s node-view runtime, a React component
 * and `react-intl` into that bundle, and the gate caught exactly that: an extra request and
 * ~15 KB on `ui:widget-load`. TipTap renders `renderHTML` on its own, so the node costs a few
 * lines and nothing else. The card the READER sees is built by `generateContentHTML` on the
 * display surfaces, which is where the styling belongs anyway.
 */
import { Node } from '@tiptap/core'

/** What a stored attachment node carries. Kept flat: TipTap attrs must be JSON scalars. */
export interface FileAttachmentAttrs {
  src: string | null
  fileId: string | null
  name: string
  contentType: string
  size: number
  family: string
}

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
    // The same data-* contract `generateContentHTML` emits, so a round trip through the
    // editor is lossless and the read-time token rewrite recognises the node either way.
    return [
      'a',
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
      String(HTMLAttributes.name ?? ''),
    ]
  },
})
