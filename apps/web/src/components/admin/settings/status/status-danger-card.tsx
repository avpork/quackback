import { useState } from 'react'
import { toast } from 'sonner'
import { SettingsCard } from '@/components/admin/settings/settings-card'
import { SettingRow, SettingRows } from '@/components/admin/settings/setting-row'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { useClearStatusHistory } from '@/lib/client/mutations/status'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

/**
 * "Clear incident history" (Status Product Spec §8): hard-deletes resolved
 * incidents/maintenance and the uptime history, keeping components and any
 * still-open incident. Guarded by a confirm dialog.
 */
export function StatusDangerCard() {
  const intl = useOptionalIntl()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const clearHistory = useClearStatusHistory()

  const handleConfirm = async () => {
    try {
      const result = await clearHistory.mutateAsync()
      toast.success(
        intl.formatMessage(
          {
            id: 'admin.settings.status.danger.cleared',
            defaultMessage:
              'Cleared {count, plural, one {# resolved incident} other {# resolved incidents}} and uptime history.',
          },
          { count: result.incidents }
        )
      )
      setConfirmOpen(false)
    } catch {
      toast.error(
        intl.formatMessage({
          id: 'admin.settings.status.danger.clearFailed',
          defaultMessage: 'Could not clear history. Please try again.',
        })
      )
    }
  }

  return (
    <SettingsCard
      title={intl.formatMessage({
        id: 'admin.settings.status.danger.title',
        defaultMessage: 'Danger zone',
      })}
      variant="danger"
    >
      <SettingRows>
        <SettingRow
          label={intl.formatMessage({
            id: 'admin.settings.status.danger.clearLabel',
            defaultMessage: 'Clear incident history',
          })}
          description={intl.formatMessage({
            id: 'admin.settings.status.danger.clearDescription',
            defaultMessage: 'Deletes resolved incidents, their updates and uptime history',
          })}
          control={
            <Button variant="outline-destructive" size="sm" onClick={() => setConfirmOpen(true)}>
              {intl.formatMessage({
                id: 'admin.settings.status.danger.clearButton',
                defaultMessage: 'Clear history',
              })}
            </Button>
          }
        />
      </SettingRows>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={intl.formatMessage({
          id: 'admin.settings.status.danger.confirmTitle',
          defaultMessage: 'Delete incident history?',
        })}
        description={intl.formatMessage({
          id: 'admin.settings.status.danger.confirmDescription',
          defaultMessage:
            'This permanently deletes every resolved incident, its updates, and all uptime history. Your components and any open incident are kept. This cannot be undone.',
        })}
        confirmLabel={intl.formatMessage({
          id: 'admin.settings.status.danger.confirmLabel',
          defaultMessage: 'Delete incident history',
        })}
        variant="destructive"
        isPending={clearHistory.isPending}
        onConfirm={handleConfirm}
      />
    </SettingsCard>
  )
}
