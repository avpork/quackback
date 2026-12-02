import { SettingsCard } from '@/components/admin/settings/settings-card'
import { Switch } from '@/components/ui/switch'
import { SettingRow, SettingRows } from '@/components/admin/settings/setting-row'
import type { StatusSettings } from '@/lib/shared/status-settings'
import { SurfaceSenderRow } from '@/components/admin/channels/surface-sender-row'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

interface StatusNotificationsCardProps {
  settings: StatusSettings
  onChange: (patch: Partial<StatusSettings>) => void
  disabled?: boolean
}

export function StatusNotificationsCard({
  settings,
  onChange,
  disabled,
}: StatusNotificationsCardProps) {
  const intl = useOptionalIntl()
  return (
    <SettingsCard
      title={intl.formatMessage({
        id: 'admin.settings.status.notifications.title',
        defaultMessage: 'Notifications',
      })}
    >
      <SettingRows>
        <SettingRow
          label={intl.formatMessage({
            id: 'admin.settings.status.notifications.emailLabel',
            defaultMessage: 'Email notifications',
          })}
          description={intl.formatMessage({
            id: 'admin.settings.status.notifications.emailDescription',
            defaultMessage:
              'Email subscribers when an incident is published or maintenance is scheduled',
          })}
          htmlFor="status-emails"
          control={
            <Switch
              id="status-emails"
              checked={!settings.emailsDisabled}
              onCheckedChange={(checked) => onChange({ emailsDisabled: !checked })}
              disabled={disabled}
            />
          }
        />
        <SurfaceSenderRow surface="status" />
      </SettingRows>
    </SettingsCard>
  )
}
