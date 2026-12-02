import { useMemo, useState } from 'react'
import { ArrowPathIcon, HashtagIcon, LockClosedIcon } from '@heroicons/react/24/solid'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useUpdateIntegration } from '@/lib/client/mutations'
import { adminQueries } from '@/lib/client/queries/admin'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  fetchDiscordChannelsFn,
  type DiscordChannel,
} from '@/integrations/discord/server/functions'
import {
  NotificationChannelRouter,
  type NotificationChannel,
  type EventConfig,
} from '@/components/admin/settings/integrations/shared/notification-channel-router'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

interface EventMapping {
  id: string
  eventType: string
  enabled: boolean
}

interface DiscordConfigProps {
  integrationId: string
  initialConfig: { channelId?: string }
  initialEventMappings: EventMapping[]
  notificationChannels?: NotificationChannel[]
  enabled: boolean
}

const DISCORD_EVENT_CONFIG: EventConfig[] = [
  {
    id: 'post.created',
    label: intl.formatMessage({
      id: 'integrations.events.eventPostCreated',
      defaultMessage: 'New post submitted',
    }),
    shortLabel: intl.formatMessage({
      id: 'integrations.events.eventPostCreatedShort',
      defaultMessage: 'New post',
    }),
    description: intl.formatMessage({
      id: 'integrations.events.eventPostCreatedHint',
      defaultMessage: 'When someone submits a new post',
    }),
    group: 'Feedback',
    groupId: 'integrations.events.groupFeedback',
  },
  {
    id: 'post.status_changed',
    label: intl.formatMessage({
      id: 'integrations.events.eventPostStatus',
      defaultMessage: 'Post status changed',
    }),
    shortLabel: intl.formatMessage({
      id: 'integrations.events.eventPostStatusShort',
      defaultMessage: 'Status',
    }),
    description: intl.formatMessage({
      id: 'integrations.events.eventPostStatusHint',
      defaultMessage: "When a post's status is updated",
    }),
    group: 'Feedback',
    groupId: 'integrations.events.groupFeedback',
  },
  {
    id: 'comment.created',
    label: intl.formatMessage({
      id: 'integrations.events.eventComment',
      defaultMessage: 'New comment posted',
    }),
    shortLabel: intl.formatMessage({
      id: 'integrations.events.eventCommentShort',
      defaultMessage: 'Comment',
    }),
    description: intl.formatMessage({
      id: 'integrations.events.eventCommentHint',
      defaultMessage: 'When someone comments on a post',
    }),
    group: 'Feedback',
    groupId: 'integrations.events.groupFeedback',
  },
  {
    id: 'conversation.created',
    label: intl.formatMessage({
      id: 'integrations.events.eventConversation',
      defaultMessage: 'New conversation',
    }),
    shortLabel: intl.formatMessage({
      id: 'integrations.events.eventConversationShort',
      defaultMessage: 'New chat',
    }),
    description: intl.formatMessage({
      id: 'integrations.events.eventConversationHint',
      defaultMessage: 'When a customer starts a conversation. Quotes their first message.',
    }),
    group: 'Support',
    groupId: 'integrations.events.groupSupport',
  },
  {
    id: 'message.created',
    label: intl.formatMessage({
      id: 'integrations.events.eventMessage',
      defaultMessage: 'Customer message',
    }),
    shortLabel: intl.formatMessage({
      id: 'integrations.events.eventMessageShort',
      defaultMessage: 'Message',
    }),
    description: intl.formatMessage({
      id: 'integrations.events.eventMessageHint',
      defaultMessage:
        'When a customer sends a message. Skipped while their assigned teammate is online.',
    }),
    group: 'Support',
    groupId: 'integrations.events.groupSupport',
  },
]

function useDiscordChannels() {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ['discord-channels'],
    queryFn: () => fetchDiscordChannelsFn(),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  })

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['discord-channels'] })
  }

  return {
    channels: query.data ?? [],
    loading: query.isLoading || query.isFetching,
    error: query.isError ? 'Failed to load channels. Please try again.' : null,
    refresh,
  }
}

export function DiscordConfig({
  integrationId,
  initialConfig,
  initialEventMappings,
  notificationChannels: initialChannels,
  enabled,
}: DiscordConfigProps) {
  const updateMutation = useUpdateIntegration()
  const intl = useOptionalIntl()
  const {
    channels,
    loading: loadingChannels,
    error: channelError,
    refresh: refreshChannels,
  } = useDiscordChannels()
  const boardsQuery = useQuery(adminQueries.boards())
  const boards = useMemo(
    () => (boardsQuery.data ?? []).map((b) => ({ id: b.id, name: b.name })),
    [boardsQuery.data]
  )
  const [integrationEnabled, setIntegrationEnabled] = useState(enabled)

  // Use notificationChannels if provided; otherwise synthesize from legacy
  // single-channel config so the user can keep editing without re-adding.
  const notificationChannels = useMemo<NotificationChannel[]>(() => {
    if (initialChannels?.length) return initialChannels
    if (!initialConfig.channelId) return []
    return [
      {
        channelId: initialConfig.channelId,
        events: DISCORD_EVENT_CONFIG.map((e) => ({
          eventType: e.id,
          enabled: initialEventMappings.find((m) => m.eventType === e.id)?.enabled ?? false,
        })),
        boardIds: null,
      },
    ]
  }, [initialChannels, initialConfig.channelId, initialEventMappings])

  const handleEnabledChange = (checked: boolean) => {
    setIntegrationEnabled(checked)
    updateMutation.mutate({ id: integrationId, enabled: checked })
  }

  const saving = updateMutation.isPending

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Label htmlFor="enabled-toggle" className="text-base font-medium">
            {intl.formatMessage({
              id: 'admin.settings.integrations.discord.enabled',
              defaultMessage: 'Notifications enabled',
            })}
          </Label>
          <p className="text-xs text-muted-foreground">
            {intl.formatMessage({
              id: 'admin.settings.integrations.discord.enabledHint',
              defaultMessage: 'Turn off to pause all Discord notifications',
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

      <div className="border-t border-border/30" />

      <div className="space-y-3">
        <div>
          <Label className="text-base font-medium">
            {intl.formatMessage({
              id: 'admin.settings.integrations.discord.routing',
              defaultMessage: 'Notification routing',
            })}
          </Label>
          <p className="text-xs text-muted-foreground">
            {intl.formatMessage({
              id: 'admin.settings.integrations.discord.routingHint',
              defaultMessage: 'Choose which events reach each Discord channel',
            })}
          </p>
        </div>

        <NotificationChannelRouter<DiscordChannel>
          integrationId={integrationId}
          enabled={integrationEnabled}
          events={DISCORD_EVENT_CONFIG}
          channels={channels}
          notificationChannels={notificationChannels}
          boards={boards}
          loadingChannels={loadingChannels}
          channelError={channelError}
          onRefreshChannels={refreshChannels}
          renderChannelIcon={(channel) => {
            const Icon = channel?.isPrivate ? LockClosedIcon : HashtagIcon
            return <Icon className="h-3.5 w-3.5 text-muted-foreground" />
          }}
        />
      </div>

      {saving && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <ArrowPathIcon className="h-4 w-4 animate-spin" />
          <span>
            {intl.formatMessage({
              id: 'admin.settings.integrations.discord.saving',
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
