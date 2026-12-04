import { useState, useCallback, lazy, Suspense, useRef } from 'react'
import { useKeyboardSubmit } from '@/lib/client/hooks/use-keyboard-submit'
import { ModalFooter } from '@/components/shared/modal-footer'
import { useForm, Controller } from 'react-hook-form'
import { standardSchemaResolver } from '@hookform/resolvers/standard-schema'
import { createPostSchema } from '@/lib/shared/schemas/posts'
import { useCreatePost } from '@/lib/client/mutations/posts'
import type { CreatePostInput } from '@/lib/shared/types'
import { useSimilarPosts } from '@/lib/client/hooks/use-similar-posts'
import { usePostMediaUpload } from '@/lib/client/hooks/use-image-upload'
import { DialogContent, DialogTitle } from '@/components/ui/dialog'
import { FolderIcon, TagIcon, UserIcon } from '@heroicons/react/24/outline'
import { LazyRichTextEditor } from '@/components/ui/lazy-rich-text-editor'
import { Skeleton } from '@/components/ui/skeleton'
// Defer framer-motion via the public similar-posts-card lazy boundary so the
// admin/feedback bundle no longer pulls framer-motion into the SSR bundle.
const SimilarPostsCard = lazy(() =>
  import('@/components/public/similar-posts-card').then((m) => ({ default: m.SimilarPostsCard }))
)
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { FormError } from '@/components/shared/form-error'
import { TitleInput } from '@/components/shared/title-input'
import { AttachFileButton, usePostFileUpload } from '@/components/shared/attach-file-button'
import { toastError } from '@/lib/client/error-notice'
import { AuthorSelector, type NewAuthor } from '@/components/shared/author-selector'
import { useCreatePortalUser, useUpdatePortalUser } from '@/lib/client/mutations'
import { cn } from '@/lib/shared/utils'
import type { JSONContent } from '@tiptap/react'
import type { EditorDocument, RichTextEditorHandle } from '@/components/ui/rich-text-editor'
import type { Board, PostTag, PostStatusEntity } from '@/lib/shared/db-types'
import type { CurrentUser } from '@/lib/shared/types/inbox'
import { Form } from '@/components/ui/form'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

interface CreatePostDialogContentProps {
  boards: Board[]
  tags: PostTag[]
  statuses: PostStatusEntity[]
  currentUser: CurrentUser
  onPostCreated?: () => void
  open: boolean
  setOpen: (open: boolean) => void
}

/**
 * The create-post form inside its dialog. `CreatePostDialog` loads it on first
 * open, so the form library, selects and editor stay off the Feedback page's
 * first load, and mounts it afresh on each open, so every post starts empty.
 */
export function CreatePostDialogContent({
  boards,
  tags,
  statuses,
  currentUser,
  onPostCreated,
  open,
  setOpen,
}: CreatePostDialogContentProps) {
  const intl = useOptionalIntl()
  const defaultStatusId = statuses.find((s) => s.isDefault)?.id || statuses[0]?.id || ''
  const [contentJson, setContentJson] = useState<JSONContent | null>(null)

  const { upload: uploadMedia } = usePostMediaUpload()
  // CT-503: a PDF attached here goes through the dashboard upload route (/api/upload/file),
  // because this dialog runs under an admin session.
  const uploadPostFile = usePostFileUpload('/api/upload/file')
  // CT-503: attach failures are reported through 	oastError, which this dialog already uses.
  // The live editor, so the paperclip row can insert into the same document.
  const contentEditorRef = useRef<RichTextEditorHandle | null>(null)
  const [authorPrincipalId, setAuthorPrincipalId] = useState(currentUser.principalId)
  const createPostMutation = useCreatePost()
  const createUserMutation = useCreatePortalUser()
  const updateUserMutation = useUpdatePortalUser()
  const handleCreateUser = async (data: { name: string; email?: string }): Promise<NewAuthor> => {
    const result = await createUserMutation.mutateAsync(data)
    return result
  }
  const handleEditUser = async (data: {
    principalId: string
    name: string
    email?: string
  }): Promise<NewAuthor> => {
    await updateUserMutation.mutateAsync({
      principalId: data.principalId,
      name: data.name,
      email: data.email || undefined,
    })
    return { principalId: data.principalId, name: data.name, email: data.email || null }
  }
  const userMutationPending = createUserMutation.isPending || updateUserMutation.isPending

  const form = useForm({
    resolver: standardSchemaResolver(createPostSchema),
    defaultValues: {
      title: '',
      content: '',
      boardId: boards[0]?.id || '',
      statusId: defaultStatusId,
      tagIds: [] as string[],
    },
  })

  const handleContentChange = useCallback(
    (document: EditorDocument) => {
      setContentJson(document.json())
      form.setValue('content', document.markdown(), { shouldValidate: false, shouldDirty: true })
    },
    [form]
  )

  const handleSubmit = form.handleSubmit((data) => {
    createPostMutation.mutate(
      {
        title: data.title,
        content: data.content,
        boardId: data.boardId,
        statusId: data.statusId,
        tagIds: data.tagIds,
        // No details written means no document: the post carries its title alone.
        ...(contentJson ? { contentJson } : {}),
        authorPrincipalId,
      } as CreatePostInput & { authorPrincipalId?: string },
      {
        onSuccess: () => {
          setOpen(false)
          onPostCreated?.()
        },
      }
    )
  })

  const handleKeyDown = useKeyboardSubmit(handleSubmit)

  const watchedTitle = form.watch('title')
  const watchedBoardId = form.watch('boardId')
  const watchedStatusId = form.watch('statusId')

  const { posts: similarPosts } = useSimilarPosts({
    title: watchedTitle,
    enabled: open && !!watchedBoardId,
  })

  const selectedBoard = boards.find((b) => b.id === watchedBoardId)
  const selectedStatus = statuses.find((s) => s.id === watchedStatusId)

  const createTitle = intl.formatMessage({
    id: 'admin.feedback.postForm.createTitle',
    defaultMessage: 'Create new post',
  })
  const selectBoardLabel = intl.formatMessage({
    id: 'admin.feedback.postForm.selectBoard',
    defaultMessage: 'Select board',
  })
  const boardLabel = intl.formatMessage({
    id: 'admin.feedback.postForm.board',
    defaultMessage: 'Board',
  })
  const statusLabel = intl.formatMessage({
    id: 'admin.feedback.postForm.status',
    defaultMessage: 'Status',
  })

  return (
    <DialogContent
      className="w-[95vw] max-w-5xl p-0 gap-0 overflow-hidden"
      onKeyDown={handleKeyDown}
    >
      {/*
        A VISIBLE title with a rule under it, which is what the task's mock shows.
        It was `sr-only` before, so the dialog opened with no heading at all and the
        form began immediately — the difference the reviewer reported.
      */}
      <div className="border-b border-border/60 px-4 sm:px-6 py-3">
        <DialogTitle className="text-base font-semibold">{createTitle}</DialogTitle>
      </div>

      <Form {...form}>
        <form onSubmit={handleSubmit}>
          <div className="flex min-h-[420px]">
            {/* Left column: Title + Content */}
            <div className="flex-1 min-w-0 flex flex-col">
              <div className="px-4 sm:px-6 py-4 space-y-2 flex-1">
                {createPostMutation.isError && (
                  <FormError
                    message={createPostMutation.error.message}
                    className="px-3 py-2 mb-4"
                  />
                )}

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
                  The rule between the title and the description, per the task's mock.
                  It is what visually separates "name the suggestion" from "describe it",
                  which the two labels alone did not do.
                */}
                <div className="border-t border-border/60 !mt-4 pt-4" />

                <FormField
                  control={form.control}
                  name="content"
                  render={() => (
                    <FormItem>
                      {/* The mock shows the description field named, directly beneath
                          the title with no explanatory copy between them. The label is a
                          plain FormLabel, not a FormDescription: the task forbids a
                          hint line, and FormDescription would render one. */}
                      <FormLabel className="text-sm font-medium">
                        {intl.formatMessage({
                          id: 'admin.feedback.postForm.detailsLabel',
                          defaultMessage: 'Detailed description',
                        })}
                      </FormLabel>
                      <FormControl>
                        <Suspense
                          fallback={
                            <Skeleton
                              className="w-full rounded-md"
                              style={{ minHeight: '200px' }}
                            />
                          }
                        >
                          <LazyRichTextEditor
                            value={contentJson || ''}
                            onDocumentChange={handleContentChange}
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
                              images: true,
                              videos: true,
                              tables: true,
                              embeds: true,
                              quackbackEmbeds: true,
                              bubbleMenu: true,
                              slashMenu: true,
                            }}
                            onImageUpload={uploadMedia}
                            onVideoUpload={uploadMedia}
                            onFileUpload={uploadPostFile}
                            editorRef={contentEditorRef}
                          />
                        </Suspense>
                      </FormControl>
                      {/*
                        The paperclip row the task's mock shows under the description.
                        It inserts into the SAME document the editor holds, through the
                        editor's own media path, so an attached file behaves exactly like
                        one added from the toolbar or dropped on the surface.
                      */}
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
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Similar posts card */}
              <div className="px-4 sm:px-6">
                <Suspense fallback={null}>
                  <SimilarPostsCard
                    posts={similarPosts}
                    show={watchedTitle.length >= 10}
                    className="pt-2"
                  />
                </Suspense>
              </div>
            </div>

            {/* Right sidebar: Metadata (lg+) */}
            <aside className="hidden lg:block w-64 shrink-0 border-l border-border/30 bg-muted/5">
              <div className="p-4 space-y-5">
                {/* Author */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <UserIcon className="h-4 w-4" />
                    <span>
                      {intl.formatMessage({
                        id: 'admin.feedback.postForm.author',
                        defaultMessage: 'Author',
                      })}
                    </span>
                  </div>
                  <AuthorSelector
                    value={authorPrincipalId}
                    onChange={setAuthorPrincipalId}
                    fallbackName={currentUser.name}
                    onCreateUser={handleCreateUser}
                    onEditUser={handleEditUser}
                    isCreating={userMutationPending}
                  />
                </div>

                {/* Board */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <FolderIcon className="h-4 w-4" />
                    <span>{boardLabel}</span>
                  </div>
                  <FormField
                    control={form.control}
                    name="boardId"
                    render={({ field }) => (
                      <FormItem>
                        <Select onValueChange={field.onChange} value={field.value as string}>
                          <FormControl>
                            <SelectTrigger size="sm" className="w-full text-xs">
                              <SelectValue placeholder={selectBoardLabel}>
                                {selectedBoard?.name || selectBoardLabel}
                              </SelectValue>
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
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
                </div>

                {/* Status */}
                <div className="space-y-1.5">
                  <span className="text-sm text-muted-foreground">{statusLabel}</span>
                  <FormField
                    control={form.control}
                    name="statusId"
                    render={({ field }) => (
                      <FormItem>
                        <Select
                          onValueChange={field.onChange}
                          value={field.value as string | undefined}
                        >
                          <FormControl>
                            <SelectTrigger size="sm" className="w-full text-xs">
                              <SelectValue>
                                {selectedStatus && (
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className="h-2 w-2 rounded-full shrink-0"
                                      style={{ backgroundColor: selectedStatus.color }}
                                    />
                                    {selectedStatus.name}
                                  </div>
                                )}
                              </SelectValue>
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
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

                {/* Tags */}
                {tags.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <TagIcon className="h-4 w-4" />
                      <span>
                        {intl.formatMessage({
                          id: 'admin.feedback.postForm.tags',
                          defaultMessage: 'Tags',
                        })}
                      </span>
                    </div>
                    <Controller
                      control={form.control}
                      name="tagIds"
                      render={({ field }) => {
                        const selectedIds = (field.value ?? []) as string[]
                        return (
                          <div className="flex flex-wrap gap-1">
                            {tags.map((tag) => {
                              const isSelected = selectedIds.includes(tag.id)
                              return (
                                <Badge
                                  key={tag.id}
                                  variant="secondary"
                                  className={cn(
                                    'cursor-pointer text-[11px] transition-colors',
                                    isSelected
                                      ? 'bg-foreground text-background hover:bg-foreground/90'
                                      : 'hover:bg-muted/80'
                                  )}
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
                  </div>
                )}
              </div>
            </aside>
          </div>

          {/* Inline metadata strip (below lg) */}
          <div className="lg:hidden border-t border-border/30 px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <AuthorSelector
                value={authorPrincipalId}
                onChange={setAuthorPrincipalId}
                fallbackName={currentUser.name}
                onCreateUser={handleCreateUser}
                onEditUser={handleEditUser}
                isCreating={userMutationPending}
              />
              <FormField
                control={form.control}
                name="boardId"
                render={({ field }) => (
                  <FormItem className="flex-none">
                    <Select onValueChange={field.onChange} value={field.value as string}>
                      <FormControl>
                        <SelectTrigger size="sm" className="text-xs">
                          <FolderIcon className="h-3.5 w-3.5 mr-1 text-muted-foreground" />
                          <SelectValue placeholder={boardLabel}>
                            {selectedBoard?.name || boardLabel}
                          </SelectValue>
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {boards.map((board) => (
                          <SelectItem key={board.id} value={board.id}>
                            {board.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="statusId"
                render={({ field }) => (
                  <FormItem className="flex-none">
                    <Select
                      onValueChange={field.onChange}
                      value={field.value as string | undefined}
                    >
                      <FormControl>
                        <SelectTrigger size="sm" className="text-xs">
                          <SelectValue placeholder={statusLabel}>
                            {selectedStatus && (
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="h-2 w-2 rounded-full shrink-0"
                                  style={{ backgroundColor: selectedStatus.color }}
                                />
                                {selectedStatus.name}
                              </div>
                            )}
                          </SelectValue>
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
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
                  </FormItem>
                )}
              />
              {tags.length > 0 && (
                <Controller
                  control={form.control}
                  name="tagIds"
                  render={({ field }) => {
                    const selectedIds = (field.value ?? []) as string[]
                    return (
                      <div className="flex flex-wrap gap-1">
                        {tags.map((tag) => {
                          const isSelected = selectedIds.includes(tag.id)
                          return (
                            <Badge
                              key={tag.id}
                              variant="secondary"
                              className={cn(
                                'cursor-pointer text-[11px] transition-colors',
                                isSelected
                                  ? 'bg-foreground text-background hover:bg-foreground/90'
                                  : 'hover:bg-muted/80'
                              )}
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
          </div>

          <ModalFooter
            onCancel={() => setOpen(false)}
            submitLabel={
              createPostMutation.isPending
                ? intl.formatMessage({
                    id: 'admin.people.new.creating',
                    defaultMessage: 'Creating…',
                  })
                : intl.formatMessage({
                    id: 'admin.feedback.postForm.createPost',
                    defaultMessage: 'Create post',
                  })
            }
            isPending={createPostMutation.isPending}
            hintAction={intl.formatMessage({
              id: 'admin.feedback.postForm.toCreate',
              defaultMessage: 'to create',
            })}
          />
        </form>
      </Form>
    </DialogContent>
  )
}
