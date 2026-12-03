import { SettingsPage } from '@/components/admin/settings/settings-page'
import { SettingsCard } from '@/components/admin/settings/settings-card'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { ImportCsv } from './import-csv'
import { ImportHistoryList } from './import-history-list'
import { ExportWorkspaceAction } from './export-workspace-action'
import { ExportHistoryList } from './export-history-list'

export function ImportsHubPage() {
  const intl = useOptionalIntl()
  return (
    <SettingsPage page="/admin/settings/imports" width="wide">
      <SettingsCard
        title={intl.formatMessage({
          id: 'admin.settings.imports.importTitle',
          defaultMessage: 'Import',
        })}
        description="Import posts from a CSV exported from any tool."
      >
        <ImportCsv />
      </SettingsCard>

      <SettingsCard
        title={intl.formatMessage({
          id: 'admin.settings.imports.hub.exportTitle',
          defaultMessage: 'Export workspace data',
        })}
        description="Everything as one ZIP. Download links expire after 7 days."
        action={<ExportWorkspaceAction />}
        flush
      >
        <ExportHistoryList />
      </SettingsCard>

      <SettingsCard
        title={intl.formatMessage({
          id: 'admin.settings.imports.hub.historyTitle',
          defaultMessage: 'Import history',
        })}
        description="Recent import runs and their results."
        flush
      >
        <ImportHistoryList />
      </SettingsCard>
    </SettingsPage>
  )
}
