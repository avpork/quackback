import { useState } from 'react'
import { ArrowPathIcon } from '@heroicons/react/24/solid'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useUpdateIntegration } from '@/lib/client/mutations'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

interface EventMapping {
  id: string
  eventType: string
  enabled: boolean
}

interface ZapierConfigProps {
  integrationId: string
  initialEventMappings: EventMapping[]
  enabled: boolean
}

const EVENT_CONFIG = [
  {
    id: 'post.created' as const,
    label: 'New feedback submitted',
    labelId: 'admin.settings.integrations.zapier.eventPostCreated',
    description: 'When a user submits new feedback',
    descriptionId: 'admin.settings.integrations.zapier.eventPostCreatedHint',
  },
  {
    id: 'post.status_changed' as const,
    label: 'Feedback status changed',
    labelId: 'admin.settings.integrations.zapier.eventPostStatus',
    description: 'When the status of a feedback post is updated',
    descriptionId: 'admin.settings.integrations.zapier.eventPostStatusHint',
  },
  {
    id: 'comment.created' as const,
    label: 'New comment on feedback',
    labelId: 'admin.settings.integrations.zapier.eventComment',
    description: 'When someone comments on a feedback post',
    descriptionId: 'admin.settings.integrations.zapier.eventCommentHint',
  },
]

export function ZapierConfig({ integrationId, initialEventMappings, enabled }: ZapierConfigProps) {
  const updateMutation = useUpdateIntegration()
  const intl = useOptionalIntl()
  const [integrationEnabled, setIntegrationEnabled] = useState(enabled)
  const [eventSettings, setEventSettings] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      EVENT_CONFIG.map((event) => [
        event.id,
        initialEventMappings.find((m) => m.eventType === event.id)?.enabled ?? false,
      ])
    )
  )

  const handleEnabledChange = (checked: boolean) => {
    setIntegrationEnabled(checked)
    updateMutation.mutate({ id: integrationId, enabled: checked })
  }

  const handleEventToggle = (eventId: string, checked: boolean) => {
    const newSettings = { ...eventSettings, [eventId]: checked }
    setEventSettings(newSettings)
    updateMutation.mutate({
      id: integrationId,
      eventMappings: Object.entries(newSettings).map(([eventType, enabled]) => ({
        eventType,
        enabled,
      })),
    })
  }

  const saving = updateMutation.isPending

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Label htmlFor="enabled-toggle" className="text-base font-medium">
            {intl.formatMessage({
              id: 'admin.settings.integrations.zapier.enabled',
              defaultMessage: 'Webhook enabled',
            })}
          </Label>
          <p className="text-xs text-muted-foreground">
            {intl.formatMessage({
              id: 'admin.settings.integrations.zapier.enabledHint',
              defaultMessage: 'Turn off to pause all Zapier webhook notifications',
            })}
          </p>
        </div>
        <Switch
          id="enabled-toggle"
          checked={integrationEnabled}
          onCheckedChange={handleEnabledChange}
          disabled={saving}
        />
      </div>

      <div className="space-y-3">
        <Label className="text-base font-medium">
          {intl.formatMessage({
            id: 'admin.settings.integrations.zapier.events',
            defaultMessage: 'Events',
          })}
        </Label>
        <p className="text-xs text-muted-foreground">
          {intl.formatMessage({
            id: 'admin.settings.integrations.zapier.eventsHint',
            defaultMessage: 'Choose which events trigger your Zap',
          })}
        </p>
        <div className="space-y-3 pt-2">
          {EVENT_CONFIG.map((event) => (
            <div
              key={event.id}
              className="flex items-center justify-between rounded-lg border border-border/50 p-3"
            >
              <div>
                <div className="font-medium text-sm">
                  {intl.formatMessage({ id: event.labelId, defaultMessage: event.label })}
                </div>
                <div className="text-xs text-muted-foreground">
                  {intl.formatMessage({
                    id: event.descriptionId,
                    defaultMessage: event.description,
                  })}
                </div>
              </div>
              <Switch
                checked={eventSettings[event.id] ?? false}
                onCheckedChange={(checked) => handleEventToggle(event.id, checked)}
                disabled={saving || !integrationEnabled}
              />
            </div>
          ))}
        </div>
      </div>

      {saving && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <ArrowPathIcon className="h-4 w-4 animate-spin" />
          <span>
            {intl.formatMessage({
              id: 'admin.settings.integrations.zapier.saving',
              defaultMessage: 'Saving...',
            })}
          </span>
        </div>
      )}

      {updateMutation.isError && (
        <div className="text-sm text-destructive">
          {updateMutation.error?.message || 'Failed to save changes'}
        </div>
      )}
    </div>
  )
}
