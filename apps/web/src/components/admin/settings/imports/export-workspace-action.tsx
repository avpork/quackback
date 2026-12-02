import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline'
import { Button } from '@/components/ui/button'
import { TimeAgo } from '@/components/ui/time-ago'
import { toast } from 'sonner'
import { settingsQueries } from '@/lib/client/queries/settings'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

const IN_FLIGHT_STATUSES = new Set(['pending', 'running'])

/**
 * The workspace export action: starts the async export and reflects
 * the in-flight run. Shares the ['export-runs'] query cache with the history
 * list, so starting a run here immediately polls/disables everywhere.
 */
export function ExportWorkspaceAction() {
  const intl = useOptionalIntl()
  const queryClient = useQueryClient()
  const [isSubmitting, setIsSubmitting] = useState(false)

  const { data: runs } = useQuery({
    ...settingsQueries.exportRuns(),
    refetchInterval: (query) =>
      query.state.data?.some((r) => IN_FLIGHT_STATUSES.has(r.status)) ? 2000 : false,
  })
  const activeRun = runs?.find((r) => IN_FLIGHT_STATUSES.has(r.status))
  const startFailed = intl.formatMessage({
    id: 'admin.settings.imports.exportAction.startFailed',
    defaultMessage: 'Could not start the export. Please try again.',
  })

  async function startExport() {
    setIsSubmitting(true)
    try {
      const res = await fetch('/api/export/workspace', { method: 'POST' })
      if (res.status === 202) {
        toast.success(
          intl.formatMessage({
            id: 'admin.settings.imports.exportAction.started',
            defaultMessage: 'Export started. It will appear below in a moment.',
          })
        )
      } else if (res.status === 409) {
        toast.info(
          intl.formatMessage({
            id: 'admin.settings.imports.exportAction.alreadyRunning',
            defaultMessage: 'An export is already running.',
          })
        )
      } else if (res.status === 403) {
        toast.error(
          intl.formatMessage({
            id: 'admin.settings.imports.exportAction.adminsOnly',
            defaultMessage: 'Only admins can export workspace data.',
          })
        )
      } else {
        toast.error(startFailed)
      }
    } catch {
      toast.error(startFailed)
    } finally {
      setIsSubmitting(false)
      await queryClient.invalidateQueries({ queryKey: ['export-runs'] })
    }
  }

  return (
    <div className="flex items-center gap-3">
      <Button onClick={startExport} disabled={isSubmitting || activeRun != null}>
        <ArrowDownTrayIcon className="size-4" />
        {activeRun
          ? intl.formatMessage({
              id: 'admin.status.subscribers.exporting',
              defaultMessage: 'Exporting…',
            })
          : intl.formatMessage({
              id: 'admin.settings.imports.exportAction.export',
              defaultMessage: 'Export',
            })}
      </Button>
      {activeRun && (
        <span className="text-sm text-muted-foreground">
          {intl.formatMessage({
            id: 'admin.settings.imports.exportAction.startedLabel',
            defaultMessage: 'started',
          })}{' '}
          <TimeAgo date={activeRun.createdAt} locale="en" />
        </span>
      )}
    </div>
  )
}
