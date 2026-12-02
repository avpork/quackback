import { useQuery } from '@tanstack/react-query'
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { EmptyState } from '@/components/shared/empty-state'
import { TimeAgo } from '@/components/ui/time-ago'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { ArchiveBoxIcon } from '@heroicons/react/24/solid'
import { settingsQueries } from '@/lib/client/queries/settings'
import type { ImportRunListItem } from '@/lib/server/functions/data-runs'

const IN_FLIGHT_STATUSES = new Set(['pending', 'dry_run', 'running'])

const STATUS_LABEL: Record<ImportRunListItem['status'], { labelId: string; label: string }> = {
  pending: { labelId: 'admin.settings.imports.status.queued', label: 'Queued' },
  dry_run: { labelId: 'admin.settings.imports.status.validating', label: 'Validating' },
  running: { labelId: 'admin.settings.imports.status.importing', label: 'Importing' },
  completed: { labelId: 'admin.settings.imports.status.completed', label: 'Completed' },
  failed: { labelId: 'admin.settings.imports.status.failed', label: 'Failed' },
}

const STATUS_VARIANT: Record<
  ImportRunListItem['status'],
  'secondary' | 'default' | 'destructive' | 'success'
> = {
  pending: 'secondary',
  dry_run: 'secondary',
  running: 'default',
  completed: 'secondary',
  failed: 'destructive',
}

const SOURCE_LABEL: Record<ImportRunListItem['source'], string> = {
  csv: 'CSV',
  uservoice: 'UserVoice',
  canny: 'Canny',
  api: 'API',
}

function downloadErrorReport(run: ImportRunListItem): void {
  const blob = new Blob([JSON.stringify(run.errorReport ?? [], null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `import-errors-${run.id}.json`
  a.click()
  URL.revokeObjectURL(url)
}

export function ImportHistoryList() {
  const intl = useOptionalIntl()
  const { data: runs, isLoading } = useQuery({
    ...settingsQueries.importRuns(),
    refetchInterval: (query) => {
      const rows = query.state.data
      return rows?.some((r) => IN_FLIGHT_STATUSES.has(r.status)) ? 2000 : false
    },
  })

  if (isLoading) {
    return (
      <p className="text-sm text-muted-foreground">
        {intl.formatMessage({
          id: 'admin.settings.imports.importHistory.loading',
          defaultMessage: 'Loading import history…',
        })}
      </p>
    )
  }

  if (!runs || runs.length === 0) {
    return (
      <EmptyState
        icon={ArchiveBoxIcon}
        title={intl.formatMessage({
          id: 'admin.settings.imports.importHistory.emptyTitle',
          defaultMessage: 'No imports yet',
        })}
        description="Runs you start above show up here with their status and counts."
        className="py-8"
      />
    )
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>
              {intl.formatMessage({
                id: 'admin.analytics.signups.source',
                defaultMessage: 'Source',
              })}
            </TableHead>
            <TableHead>
              {intl.formatMessage({ id: 'files.family.other', defaultMessage: 'File' })}
            </TableHead>
            <TableHead>
              {intl.formatMessage({ id: 'inbox.filter.status', defaultMessage: 'Status' })}
            </TableHead>
            <TableHead>
              {intl.formatMessage({
                id: 'admin.settings.imports.column.counts',
                defaultMessage: 'Counts',
              })}
            </TableHead>
            <TableHead>
              {intl.formatMessage({
                id: 'admin.status.editor.started',
                defaultMessage: 'Started',
              })}
            </TableHead>
            <TableHead className="text-right">
              {intl.formatMessage({
                id: 'admin.settings.imports.column.errors',
                defaultMessage: 'Errors',
              })}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {runs.map((run) => (
            <TableRow key={run.id}>
              <TableCell>{SOURCE_LABEL[run.source]}</TableCell>
              <TableCell className="max-w-[220px] truncate" title={run.fileName}>
                {run.fileName}
              </TableCell>
              <TableCell>
                {run.status === 'completed' ? (
                  <span className="text-sm text-muted-foreground">
                    {intl.formatMessage({
                      id: STATUS_LABEL[run.status].labelId,
                      defaultMessage: STATUS_LABEL[run.status].label,
                    })}
                  </span>
                ) : (
                  <Badge variant={STATUS_VARIANT[run.status]}>
                    {intl.formatMessage({
                      id: STATUS_LABEL[run.status].labelId,
                      defaultMessage: STATUS_LABEL[run.status].label,
                    })}
                  </Badge>
                )}
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {run.totals ? (
                  <>
                    {run.totals.created}{' '}
                    {intl.formatMessage({
                      id: 'admin.settings.imports.counts.created',
                      defaultMessage: 'created',
                    })}
                    {run.totals.updated > 0 && `, ${run.totals.updated} updated`}
                    {run.totals.skipped > 0 && `, ${run.totals.skipped} skipped`}
                  </>
                ) : (
                  '-'
                )}
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">
                <TimeAgo date={run.createdAt} />
              </TableCell>
              <TableCell className="text-right">
                {run.errorReport && run.errorReport.length > 0 ? (
                  <Button variant="ghost" size="sm" onClick={() => downloadErrorReport(run)}>
                    <ArrowDownTrayIcon className="size-4" />
                    {run.errorReport.length}
                  </Button>
                ) : (
                  <span className="text-sm text-muted-foreground">0</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
