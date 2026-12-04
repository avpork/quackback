import { Controller, type UseFormReturn } from 'react-hook-form'
import { useRef } from 'react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import {
  RichTextEditor,
  type EditorDocument,
  type RichTextEditorHandle,
} from '@/components/ui/rich-text-editor'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { FormError } from '@/components/shared/form-error'
import { TitleInput } from '@/components/shared/title-input'
import { AttachFileButton, usePostFileUpload } from '@/components/shared/attach-file-button'
import { toastError } from '@/lib/client/error-notice'
import { usePostMediaUpload } from '@/lib/client/hooks/use-image-upload'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import type { JSONContent } from '@tiptap/react'
import type { Board, PostTag, PostStatusEntity } from '@/lib/shared/db-types'

interface PostFormFieldsProps {
  // oxlint-disable-next-line @typescript-eslint/no-explicit-any
  form: UseFormReturn<any>
  boards: Board[]
  statuses: PostStatusEntity[]
  tags: PostTag[]
  contentJson: JSONContent | null
  onContentChange: (document: EditorDocument) => void
  error?: string
  richMediaEnabled?: boolean
  videoEmbedsEnabled?: boolean
}

export function PostFormFields({
  form,
  boards,
  statuses,
  tags,
  contentJson,
  onContentChange,
  error,
  richMediaEnabled = true,
  videoEmbedsEnabled = true,
}: PostFormFieldsProps) {
  const intl = useOptionalIntl()
  // CT-503: this form is the admin edit surface, so it uploads with the dashboard identity.
  const uploadPostFile = usePostFileUpload('/api/upload/file')
  // CT-503: attach failures are reported through 	oastError, which this dialog already uses.
  // The live editor, so the paperclip row can insert into the same document.
  const contentEditorRef = useRef<RichTextEditorHandle | null>(null)
  const selectedBoard = boards.find((b) => b.id === form.watch('boardId'))
  const selectedStatus = statuses.find((s) => s.id === form.watch('statusId'))
  const { upload: uploadMedia } = usePostMediaUpload()
  const selectBoardLabel = intl.formatMessage({
    id: 'admin.feedback.postForm.selectBoard',
    defaultMessage: 'Select board',
  })

  return (
    <>
      {/* Header row with board and status selectors */}
      <div className="flex items-center gap-4 pt-3 px-4 sm:px-6">
        <FormField
          control={form.control}
          name="boardId"
          render={({ field }) => (
            <FormItem className="flex items-center gap-1">
              <span className="text-xs text-muted-foreground">
                {intl.formatMessage({
                  id: 'admin.feedback.postForm.boardLabel',
                  defaultMessage: 'Board:',
                })}
              </span>
              <Select onValueChange={field.onChange} value={field.value as string}>
                <FormControl>
                  <SelectTrigger
                    size="xs"
                    className="border-0 font-medium text-foreground hover:text-foreground/80 focus-visible:ring-0"
                  >
                    <SelectValue placeholder={selectBoardLabel}>
                      {selectedBoard?.name || selectBoardLabel}
                    </SelectValue>
                  </SelectTrigger>
                </FormControl>
                <SelectContent align="start">
                  {boards.map((board) => (
                    <SelectItem key={board.id} value={board.id}>
                      {board.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="statusId"
          render={({ field }) => (
            <FormItem className="flex items-center gap-1">
              <span className="text-xs text-muted-foreground">
                {intl.formatMessage({
                  id: 'admin.feedback.postForm.statusLabel',
                  defaultMessage: 'Status:',
                })}
              </span>
              <Select onValueChange={field.onChange} value={field.value as string | undefined}>
                <FormControl>
                  <SelectTrigger
                    size="xs"
                    className="border-0 font-medium text-foreground hover:text-foreground/80 focus-visible:ring-0"
                  >
                    <SelectValue>
                      {selectedStatus && (
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: selectedStatus.color }}
                          />
                          {selectedStatus.name}
                        </div>
                      )}
                    </SelectValue>
                  </SelectTrigger>
                </FormControl>
                <SelectContent align="start">
                  {statuses.map((status) => (
                    <SelectItem key={status.id} value={status.id}>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: status.color }}
                        />
                        {status.name}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      <div className="px-4 sm:px-6 py-4 space-y-2">
        {error && <FormError message={error} className="px-3 py-2 mb-4" />}

        <TitleInput
          control={form.control}
          label={intl.formatMessage({
            id: 'admin.feedback.postForm.titleLabel',
            defaultMessage: 'Short suggestion name',
          })}
          placeholder={intl.formatMessage({
            id: 'admin.feedback.postForm.titlePlaceholder',
            defaultMessage: "What's the feedback about?",
          })}
          autoFocus
        />

        {/*
          The rule between the title and the description, per the task's mock. The edit
          dialog shows the same two fields as the create dialog, so it carries the same
          separation; a divider in one and not the other would read as two designs.
        */}
        <div className="border-t border-border/60 !mt-4 pt-4" />

        <FormField
          control={form.control}
          name="content"
          render={() => (
            <FormItem>
              <FormLabel className="text-sm font-medium">
                {intl.formatMessage({
                  id: 'admin.feedback.postForm.detailsLabel',
                  defaultMessage: 'Detailed description',
                })}
              </FormLabel>
              <FormControl>
                <RichTextEditor
                  value={contentJson || ''}
                  onDocumentChange={onContentChange}
                  placeholder={intl.formatMessage({
                    id: 'admin.feedback.postForm.detailsPlaceholderHint',
                    defaultMessage:
                      'Describe what exactly you propose to change and why. Attach files if needed.',
                  })}
                  minHeight="200px"
                  borderless
                  toolbarPosition="bottom"
                  features={{
                    headings: true,
                    codeBlocks: true,
                    taskLists: true,
                    blockquotes: true,
                    dividers: true,
                    images: richMediaEnabled,
                    videos: richMediaEnabled,
                    tables: richMediaEnabled,
                    embeds: richMediaEnabled && videoEmbedsEnabled,
                    quackbackEmbeds: true,
                    bubbleMenu: true,
                    slashMenu: true,
                  }}
                  onImageUpload={richMediaEnabled ? uploadMedia : undefined}
                  onVideoUpload={richMediaEnabled ? uploadMedia : undefined}
                  onFileUpload={richMediaEnabled ? uploadPostFile : undefined}
                  editorRef={contentEditorRef}
                />
              </FormControl>
              {richMediaEnabled && (
                <AttachFileButton
                  className="mt-1 inline-flex items-center gap-2 rounded-md px-1 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
                  onFile={(file) => {
                    void contentEditorRef.current?.insertMedia(file).then((inserted) => {
                      if (!inserted) {
                        toastError(
                          new Error('unsupported'),
                          intl.formatMessage({
                            id: 'admin.feedback.postForm.attachUnsupported',
                            defaultMessage: "Couldn't attach the file. Try again.",
                          })
                        )
                      }
                    })
                  }}
                />
              )}
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Tags */}
        {tags.length > 0 && (
          <Controller
            control={form.control}
            name="tagIds"
            render={({ field }) => {
              const selectedIds = (field.value ?? []) as string[]
              return (
                <div className="flex flex-wrap gap-2 pt-2">
                  {tags.map((tag) => {
                    const isSelected = selectedIds.includes(tag.id)
                    return (
                      <Badge
                        key={tag.id}
                        variant="secondary"
                        className={`cursor-pointer text-xs transition-colors ${isSelected ? 'bg-foreground text-background hover:bg-foreground/90' : 'hover:bg-muted/80'}`}
                        onClick={() => {
                          if (isSelected) {
                            field.onChange(selectedIds.filter((id) => id !== tag.id))
                          } else {
                            field.onChange([...selectedIds, tag.id])
                          }
                        }}
                      >
                        {tag.name}
                      </Badge>
                    )
                  })}
                </div>
              )
            }}
          />
        )}
      </div>
    </>
  )
}
