import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowUpTrayIcon,
  CheckCircleIcon,
  ExclamationCircleIcon,
  ArrowDownTrayIcon,
} from '@heroicons/react/24/solid'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import type { IntlShape } from 'react-intl'
import { adminQueries } from '@/lib/client/queries/admin'
import { CSV_TEMPLATE } from '@/lib/shared/schemas/import'
import type { ImportRunListItem } from '@/lib/server/functions/data-runs'

type Step = 'idle' | 'reviewing' | 'committing' | 'done' | 'failed'

interface PreviewResponse {
  totalRows: number
  counts: {
    byBoard: Record<string, number>
    byStatus: Record<string, number>
    byAuthor: Record<string, number>
  }
  creates: { boards: string[]; statuses: string[]; tags: string[] }
  sample: {
    row: number
    title: string
    board: string | null
    status: string | null
    author: string
    isNewAuthor: boolean
    voteCount: number
    action: 'create' | 'update'
  }[]
  errors: { row: number; message: string; field?: string }[]
  updatedCount: number
}

/** The kind of CSV being brought in. Every source follows the same template; the hint says how to map it. */
const IMPORT_SOURCES = [
  {
    value: 'feedback_portal',
    label: 'Feedback portal CSV',
    labelId: 'admin.settings.imports.source.feedbackPortal.label',
    hint: 'Boards, posts, votes and comments from a feedback portal CSV export.',
    hintId: 'admin.settings.imports.source.feedbackPortal.hint',
  },
  {
    value: 'support_suite',
    label: 'Support suite CSV',
    labelId: 'admin.settings.imports.source.supportSuite.label',
    hint: 'Help articles and conversation history from a support suite CSV export.',
    hintId: 'admin.settings.imports.source.supportSuite.hint',
  },
  {
    value: 'help_center',
    label: 'Help center CSV',
    labelId: 'admin.settings.imports.source.helpCenter.label',
    hint: 'Categories and articles from a help center CSV export.',
    hintId: 'admin.settings.imports.source.helpCenter.hint',
  },
] as const

/** The selected source's mapping hint, shown under the picker. */
function sourceHint(intl: IntlShape, source: string): string | undefined {
  const found = IMPORT_SOURCES.find((s) => s.value === source)
  return found ? intl.formatMessage({ id: found.hintId, defaultMessage: found.hint }) : undefined
}

const IN_FLIGHT_RUN_STATUSES = new Set(['pending', 'dry_run', 'running'])

function downloadTemplate() {
  const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'import-template.csv'
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * Template-driven CSV import: download the template, fill it in, upload,
 * review the dry-run (counts + what would be auto-created), commit. The
 * server contract is the template itself, with no column-mapping step.
 */
export function ImportCsv() {
  const intl = useOptionalIntl()
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<Step>('idle')
  const [file, setFile] = useState<File | null>(null)
  const [source, setSource] = useState<string>(IMPORT_SOURCES[0].value)
  const [boardId, setBoardId] = useState<string>('')
  const [preview, setPreview] = useState<PreviewResponse | null>(null)
  const [runId, setRunId] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const boardsQuery = useQuery(adminQueries.boardsForSettings())
  const boards = boardsQuery.data ?? []

  const runQuery = useQuery({
    queryKey: ['import-run', runId],
    enabled: step === 'committing' && runId != null,
    refetchInterval: (query) => {
      const run = query.state.data as ImportRunListItem | undefined
      return run && IN_FLIGHT_RUN_STATUSES.has(run.status) ? 1500 : false
    },
    queryFn: async () => {
      const res = await fetch(`/api/import/runs/${runId}`)
      if (!res.ok) throw new Error('Failed to load import run')
      const body = (await res.json()) as { run: ImportRunListItem }
      return body.run
    },
  })
  const run = runQuery.data as ImportRunListItem | undefined

  // Flip out of the polling step once the run settles.
  useEffect(() => {
    if (step === 'committing' && run && !IN_FLIGHT_RUN_STATUSES.has(run.status)) {
      setStep(run.status === 'completed' ? 'done' : 'failed')
      void queryClient.invalidateQueries({ queryKey: ['import-runs'] })
      void queryClient.invalidateQueries({ queryKey: adminQueries.boardsForSettings().queryKey })
      void queryClient.invalidateQueries({ queryKey: adminQueries.boardsWithCounts().queryKey })
    }
  }, [step, run, queryClient])

  function reset() {
    setStep('idle')
    setFile(null)
    setPreview(null)
    setRunId(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  function buildFormData(mode: 'dry_run' | 'commit'): FormData {
    const formData = new FormData()
    formData.append('file', file!)
    if (boardId) formData.append('boardId', boardId)
    formData.append('mode', mode)
    return formData
  }

  async function handleFileChosen(chosen: File) {
    setIsSubmitting(true)
    try {
      const res = await fetch('/api/import', {
        method: 'POST',
        body: buildFormDataFor(chosen, boardId, 'dry_run'),
      })
      const body = await res.json()
      if (!res.ok) {
        toast.error(
          body.error ??
            intl.formatMessage({
              id: 'admin.settings.imports.csvReadError',
              defaultMessage: 'Could not read that CSV',
            })
        )
        if (fileInputRef.current) fileInputRef.current.value = ''
        return
      }
      setFile(chosen)
      setPreview(body as PreviewResponse)
      setStep('reviewing')
    } catch {
      toast.error(
        intl.formatMessage({
          id: 'admin.settings.imports.csvReadError',
          defaultMessage: 'Could not read that CSV',
        })
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleCommit() {
    setIsSubmitting(true)
    try {
      const res = await fetch('/api/import', { method: 'POST', body: buildFormData('commit') })
      const body = await res.json()
      if (res.status !== 202) {
        toast.error(
          body.error ??
            intl.formatMessage({
              id: 'admin.settings.imports.startError',
              defaultMessage: 'Could not start the import',
            })
        )
        return
      }
      setRunId(body.runId as string)
      setStep('committing')
    } catch {
      toast.error(
        intl.formatMessage({
          id: 'admin.settings.imports.startError',
          defaultMessage: 'Could not start the import',
        })
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  if (step === 'committing' || step === 'done' || step === 'failed') {
    return <ImportProgress intl={intl} step={step} run={run} onReset={reset} />
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label>
          <span className="sr-only">
            {intl.formatMessage({
              id: 'admin.settings.imports.source.label',
              defaultMessage: 'Source',
            })}
          </span>
          <Select value={source} onValueChange={setSource}>
            <SelectTrigger className="w-[200px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {IMPORT_SOURCES.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {intl.formatMessage({ id: s.labelId, defaultMessage: s.label })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <Select value={boardId} onValueChange={setBoardId}>
          <SelectTrigger className="w-[240px]">
            <SelectValue
              placeholder={intl.formatMessage({
                id: 'admin.settings.imports.defaultBoard.placeholder',
                defaultMessage: 'Default board (optional)',
              })}
            />
          </SelectTrigger>
          <SelectContent>
            {boards.map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {b.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" onClick={downloadTemplate}>
          <ArrowDownTrayIcon className="size-4" />
          {intl.formatMessage({
            id: 'admin.settings.imports.downloadTemplate',
            defaultMessage: 'Download template',
          })}
        </Button>
      </div>

      {step === 'idle' && (
        <p className="text-[13px] text-muted-foreground">{sourceHint(intl, source)}</p>
      )}

      {step === 'idle' && (
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border p-8 text-center transition-colors hover:bg-muted/40">
          <ArrowUpTrayIcon className="size-6 text-muted-foreground" />
          <span className="text-sm font-medium">
            {isSubmitting
              ? intl.formatMessage({
                  id: 'admin.settings.imports.dropZone.reading',
                  defaultMessage: 'Reading CSV…',
                })
              : file
                ? file.name
                : intl.formatMessage({
                    id: 'admin.settings.imports.dropZone.prompt',
                    defaultMessage: 'Drop your CSV here, or click to browse',
                  })}
          </span>
          <span className="text-xs text-muted-foreground">
            {intl.formatMessage({
              id: 'admin.settings.imports.dropZone.hint',
              defaultMessage:
                'Needs title and content columns, up to 10MB and 10,000 rows. Each row needs author_email or author_name. Keep source_id filled to re-run without duplicates.',
            })}
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            disabled={isSubmitting}
            onChange={(e) => {
              const chosen = e.target.files?.[0]
              if (chosen) void handleFileChosen(chosen)
            }}
          />
        </label>
      )}

      {step === 'reviewing' && preview && (
        <ImportReview
          intl={intl}
          preview={preview}
          fileName={file?.name ?? ''}
          isSubmitting={isSubmitting}
          onCommit={handleCommit}
          onReset={reset}
        />
      )}
    </div>
  )
}

function buildFormDataFor(file: File, boardId: string, mode: 'dry_run' | 'commit'): FormData {
  const formData = new FormData()
  formData.append('file', file)
  if (boardId) formData.append('boardId', boardId)
  formData.append('mode', mode)
  return formData
}

function ImportReview({
  intl,
  preview,
  fileName,
  isSubmitting,
  onCommit,
  onReset,
}: {
  intl: IntlShape
  preview: PreviewResponse
  fileName: string
  isSubmitting: boolean
  onCommit: () => void
  onReset: () => void
}) {
  const creations = [
    ...preview.creates.boards.map((name) => `${name} (board)`),
    ...preview.creates.statuses.map((name) => `${name} (status)`),
    ...preview.creates.tags.map((name) => `${name} (tag)`),
  ]
  const willCreate = preview.totalRows - preview.updatedCount - preview.errors.length

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border p-4">
        <p className="text-sm font-medium">{fileName}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {intl.formatMessage(
            {
              id: 'admin.settings.imports.review.summary',
              defaultMessage:
                '{rows} rows: {newPosts} new posts, {updates} updates, {errors} skipped with errors.',
            },
            {
              rows: preview.totalRows,
              newPosts: willCreate,
              updates: preview.updatedCount,
              errors: preview.errors.length,
            }
          )}
        </p>
        {creations.length > 0 && (
          <p className="mt-2 text-xs text-muted-foreground">
            {intl.formatMessage(
              {
                id: 'admin.settings.imports.review.willCreate',
                defaultMessage:
                  'Will create: {items}. Anything not already in your workspace is created on import.',
              },
              { items: creations.join(', ') }
            )}
          </p>
        )}
      </div>

      {preview.errors.length > 0 && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs">
          {preview.errors.slice(0, 5).map((err) => (
            <p key={err.row} className="text-destructive">
              {intl.formatMessage(
                {
                  id: 'admin.settings.imports.review.errorRow',
                  defaultMessage: 'Row {row}: {message}',
                },
                { row: err.row, message: err.message }
              )}
            </p>
          ))}
          {preview.errors.length > 5 && (
            <p className="mt-1 text-muted-foreground">
              {intl.formatMessage(
                {
                  id: 'admin.settings.imports.review.moreErrors',
                  defaultMessage:
                    '…and {count} more (full list available in import history after the run).',
                },
                { count: preview.errors.length - 5 }
              )}
            </p>
          )}
        </div>
      )}

      {preview.sample.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  {intl.formatMessage({
                    id: 'admin.settings.imports.table.row',
                    defaultMessage: 'Row',
                  })}
                </TableHead>
                <TableHead>
                  {intl.formatMessage({
                    id: 'admin.settings.imports.table.title',
                    defaultMessage: 'Title',
                  })}
                </TableHead>
                <TableHead>
                  {intl.formatMessage({
                    id: 'admin.settings.imports.table.board',
                    defaultMessage: 'Board',
                  })}
                </TableHead>
                <TableHead>
                  {intl.formatMessage({
                    id: 'admin.settings.imports.table.status',
                    defaultMessage: 'Status',
                  })}
                </TableHead>
                <TableHead>
                  {intl.formatMessage({
                    id: 'admin.settings.imports.table.author',
                    defaultMessage: 'Author',
                  })}
                </TableHead>
                <TableHead className="text-right">
                  {intl.formatMessage({
                    id: 'admin.settings.imports.table.action',
                    defaultMessage: 'Action',
                  })}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {preview.sample.map((row) => (
                <TableRow key={row.row}>
                  <TableCell className="text-muted-foreground">{row.row}</TableCell>
                  <TableCell className="max-w-[220px] truncate" title={row.title}>
                    {row.title}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {row.board ??
                      intl.formatMessage({
                        id: 'admin.settings.imports.row.defaultValue',
                        defaultMessage: 'default',
                      })}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {row.status ??
                      intl.formatMessage({
                        id: 'admin.settings.imports.row.defaultValue',
                        defaultMessage: 'default',
                      })}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {row.author}
                    {row.isNewAuthor && (
                      <Badge variant="secondary" className="ml-1.5">
                        {intl.formatMessage({
                          id: 'admin.settings.imports.badge.new',
                          defaultMessage: 'new',
                        })}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <Badge variant={row.action === 'update' ? 'default' : 'outline'}>
                      {intl.formatMessage(
                        row.action === 'update'
                          ? { id: 'admin.settings.imports.badge.update', defaultMessage: 'Update' }
                          : { id: 'admin.settings.imports.badge.create', defaultMessage: 'Create' }
                      )}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <div className="flex items-center gap-3">
        <Button onClick={onCommit} disabled={isSubmitting}>
          {isSubmitting
            ? intl.formatMessage({
                id: 'admin.settings.imports.action.starting',
                defaultMessage: 'Starting…',
              })
            : intl.formatMessage(
                {
                  id: 'admin.settings.imports.action.importPosts',
                  defaultMessage: 'Import {count} posts',
                },
                { count: willCreate }
              )}
        </Button>
        <Button variant="ghost" onClick={onReset} disabled={isSubmitting}>
          {intl.formatMessage({
            id: 'admin.settings.imports.action.chooseAnotherFile',
            defaultMessage: 'Choose a different file',
          })}
        </Button>
      </div>
    </div>
  )
}

function ImportProgress({
  intl,
  step,
  run,
  onReset,
}: {
  intl: IntlShape
  step: Step
  run: ImportRunListItem | undefined
  onReset: () => void
}) {
  if (step === 'committing') {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-border p-4">
        <ArrowDownTrayIcon className="size-5 animate-pulse text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          {intl.formatMessage({
            id: 'admin.settings.imports.progress.importing',
            defaultMessage: 'Importing… this usually takes a few seconds.',
          })}
        </p>
      </div>
    )
  }

  if (step === 'done' && run?.totals) {
    return (
      <div className="space-y-3 rounded-lg border border-border p-4">
        <div className="flex items-center gap-2">
          <CheckCircleIcon className="size-5 text-success" />
          <p className="text-sm font-medium">
            {intl.formatMessage({
              id: 'admin.settings.imports.progress.complete',
              defaultMessage: 'Import complete',
            })}
          </p>
        </div>
        <p className="text-sm text-muted-foreground">
          {intl.formatMessage(
            {
              id: 'admin.settings.imports.progress.totals',
              defaultMessage:
                '{created} created{updated, select, 0 {} other {, {updated} updated}}{skipped, select, 0 {} other {, {skipped} skipped}}{errors, select, 0 {} other { ({errors} row errors, see import history)}}.',
            },
            {
              created: run.totals.created,
              updated: run.totals.updated,
              skipped: run.totals.skipped,
              errors: run.totals.errors,
            }
          )}
        </p>
        <Button variant="outline" size="sm" onClick={onReset}>
          {intl.formatMessage({
            id: 'admin.settings.imports.progress.importAnother',
            defaultMessage: 'Import another file',
          })}
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-3 rounded-lg border border-destructive/30 p-4">
      <div className="flex items-center gap-2">
        <ExclamationCircleIcon className="size-5 text-destructive" />
        <p className="text-sm font-medium">
          {intl.formatMessage({
            id: 'admin.settings.imports.progress.failed',
            defaultMessage: 'Import failed',
          })}
        </p>
      </div>
      <p className="text-sm text-muted-foreground">
        {run?.errorReport?.[0]?.message ??
          intl.formatMessage({
            id: 'admin.settings.imports.progress.failedFallback',
            defaultMessage: 'Something went wrong while importing.',
          })}
      </p>
      <Button variant="outline" size="sm" onClick={onReset}>
        {intl.formatMessage({
          id: 'admin.settings.imports.progress.tryAgain',
          defaultMessage: 'Try again',
        })}
      </Button>
    </div>
  )
}
