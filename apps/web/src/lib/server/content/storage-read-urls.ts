/**
 * Read-time rewrite of stored asset srcs inside TipTap content.
 *
 * Persist may hold a host-independent `/api/storage/<key>`, a legacy absolute
 * URL, or a private ref whose `?read=` token was minted under a previous
 * secret or binding. Leaves that send content to a browser mint a current
 * capability here. The stored doc is not written back.
 *
 * CT-503 adds attached FILES to the nodes this covers: a suggestion's PDF lives as a
 * `fileAttachment` node whose link expires, so it needs the same treatment (and, unlike an
 * inline image, it is re-signed even when its key is a pipeline file).
 *
 * Structural walk over a copy of the doc — never a string replace over
 * serialized content.
 */
import type { JSONContent } from '@tiptap/core'
import { resignStoredAssetUrl } from '@/lib/server/storage/s3'
import { namesPipelineFile } from '@/lib/server/storage/trusted-url'

const IMAGE_NODE_TYPES = new Set(['image', 'resizableImage', 'chatImage'])

/**
 * CT-503: a node whose `src` is a stored attachment that must be re-signed on read.
 *
 * An attached file's read link EXPIRES (30 days, `hasExpiringReadToken`), so a suggestion
 * whose PDF was attached today would show a working link today and a 403 next month if the
 * stored URL went out unchanged. This is the same rule the conversation attachments follow;
 * the file node is simply another place a stored key lives.
 */
const FILE_NODE_TYPES = new Set(['fileAttachment'])

export function withCurrentStorageReadTokens(node: JSONContent): JSONContent {
  let next = node
  const isImageNode = IMAGE_NODE_TYPES.has(node.type ?? '')
  const isFileNode = FILE_NODE_TYPES.has(node.type ?? '')
  const src = typeof node.attrs?.src === 'string' ? node.attrs.src : null

  // The two node kinds are treated OPPOSITELY for a pipeline file, and that is deliberate:
  //
  //  - An IMAGE node naming a pipeline file is not inline media (the pipeline owns that key),
  //    so it keeps the link it was written with — see the note above.
  //  - A FILE ATTACHMENT node's pipeline file IS the content. Its link expires after 30 days,
  //    so it must be re-signed on every read or a suggestion's PDF stops opening a month after
  //    it was attached. This is the case the rewrite exists for.
  const shouldResign = src !== null && (isFileNode || (isImageNode && !namesPipelineFile(src)))

  if (src !== null && shouldResign) {
    const resigned = resignStoredAssetUrl(src)
    if (resigned !== src) {
      next = { ...next, attrs: { ...next.attrs, src: resigned } }
    }
  }
  if (!node.content) return next
  return { ...next, content: node.content.map(withCurrentStorageReadTokens) }
}

/** Null-preserving leave for stored `contentJson` sent to a browser. */
export function contentJsonForClient<T extends JSONContent | null | undefined>(node: T): T {
  if (!node) return node
  return withCurrentStorageReadTokens(node) as T
}
