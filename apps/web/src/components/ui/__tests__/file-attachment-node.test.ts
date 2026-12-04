import { describe, expect, it } from 'vitest'
import { buildExtensions } from '@/components/ui/rich-text-editor'

/**
 * CT-503: the attached-file node must exist in EVERY editor, whatever features are on.
 *
 * WHY THIS IS NOT COSMETIC: a suggestion stores its PDF as a `fileAttachment` node. TipTap
 * drops a node whose type is unknown to the schema, so an editor that does not carry it would
 * silently DELETE the attachment the next time the post was saved - data loss with no error.
 * Registration is therefore unconditional, like `UploadedVideo`, and this test pins that.
 */
describe('fileAttachment extension registration (CT-503)', () => {
  it('is registered with the full feature set', () => {
    const names = buildExtensions(
      { images: true, videos: true, tables: true, codeBlocks: true },
      { placeholder: 'Write...' }
    ).map((e) => (e as { name: string }).name)
    expect(names).toContain('fileAttachment')
  })

  it('is registered even with NO features enabled', () => {
    const names = buildExtensions({}, { placeholder: 'Write...' }).map(
      (e) => (e as { name: string }).name
    )
    expect(names).toContain('fileAttachment')
  })

  it('does not duplicate it, which TipTap refuses to build', () => {
    const names = buildExtensions({ images: true, videos: true }, { placeholder: 'Write...' }).map(
      (e) => (e as { name: string }).name
    )
    expect(names.filter((n) => n === 'fileAttachment')).toHaveLength(1)
  })
})
