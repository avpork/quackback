import { SettingsCard } from '@/components/admin/settings/settings-card'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import type { StatusSettings } from '@/lib/shared/status-settings'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

interface StatusGeneralCardProps {
  settings: StatusSettings
  onChange: (patch: Partial<StatusSettings>) => void
  /** Flush any debounced text save immediately (input blur). */
  onFlushText?: () => void
}

export function StatusGeneralCard({ settings, onChange, onFlushText }: StatusGeneralCardProps) {
  const intl = useOptionalIntl()
  return (
    <SettingsCard
      title={intl.formatMessage({
        id: 'admin.settings.status.general.title',
        defaultMessage: 'Page',
      })}
    >
      <div className="space-y-2">
        <Label htmlFor="status-description" className="text-sm font-medium">
          {intl.formatMessage({
            id: 'admin.settings.status.general.pageDescription',
            defaultMessage: 'Page description',
          })}
        </Label>
        {/* Not disabled while a save is pending: debounced saves fire mid-typing
            and a disabled input would drop keystrokes. */}
        <Input
          id="status-description"
          value={settings.pageDescription ?? ''}
          onChange={(e) => onChange({ pageDescription: e.target.value || null })}
          onBlur={onFlushText}
          placeholder={intl.formatMessage({
            id: 'admin.settings.status.general.pageDescriptionPlaceholder',
            defaultMessage:
              'Live status for our services. Subscribe to get notified about incidents.',
          })}
          maxLength={500}
        />
      </div>
    </SettingsCard>
  )
}
