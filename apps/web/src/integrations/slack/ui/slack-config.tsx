import { SlackAgentCard } from './slack-agent-card'
import { missingSlackScopes } from '../scopes'
import { useState } from 'react'
import { ArrowPathIcon, HashtagIcon, LockClosedIcon } from '@heroicons/react/24/solid'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useUpdateIntegration } from '@/lib/client/mutations'
import { adminQueries } from '@/lib/client/queries/admin'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchSlackChannelsFn, type SlackChannel } from '@/integrations/slack/server/functions'
import {
  NotificationChannelRouter,
  type NotificationChannel,
} from '@/components/admin/settings/integrations/shared/notification-channel-router'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

// ============================================
// Types
// ============================================

interface SlackConfigProps {
  integrationId: string
  initialConfig: { channelId?: string; scopes?: string }
  initialEventMappings: { id: string; eventType: string; enabled: boolean }[]
  notificationChannels?: NotificationChannel[]
  enabled: boolean
}

// ============================================
// Constants
// ============================================

const SLACK_EVENT_CONFIG = [
  {
    id: 'post.created' as const,
    label: 'New post submitted',
    labelId: 'admin.settings.integrations.slack.eventPostCreated',
    shortLabel: 'New post',
    shortLabelId: 'admin.settings.integrations.slack.eventPostCreatedShort',
    description: 'When someone submits a new post',
    descriptionId: 'admin.settings.integrations.slack.eventPostCreatedHint',
    group: 'Feedback',
    groupId: 'integrations.events.groupFeedback',
  },
  {
    id: 'post.status_changed' as const,
    label: 'Post status changed',
    labelId: 'admin.settings.integrations.slack.eventPostStatus',
    shortLabel: 'Status',
    shortLabelId: 'admin.settings.integrations.slack.eventPostStatusShort',
    description: "When a post's status is updated",
    descriptionId: 'admin.settings.integrations.slack.eventPostStatusHint',
    group: 'Feedback',
    groupId: 'integrations.events.groupFeedback',
  },
  {
    id: 'comment.created' as const,
    label: 'New comment posted',
    labelId: 'admin.settings.integrations.slack.eventComment',
    shortLabel: 'Comment',
    shortLabelId: 'admin.settings.integrations.slack.eventCommentShort',
    description: 'When someone comments on a post',
    descriptionId: 'admin.settings.integrations.slack.eventCommentHint',
    group: 'Feedback',
    groupId: 'integrations.events.groupFeedback',
  },
  {
    id: 'changelog.published' as const,
    label: 'Changelog published',
    labelId: 'admin.settings.integrations.slack.eventChangelog',
    shortLabel: 'Published',
    shortLabelId: 'admin.settings.integrations.slack.eventChangelogShort',
    description: 'When a changelog entry is published',
    descriptionId: 'admin.settings.integrations.slack.eventChangelogHint',
    group: 'Changelog',
    groupId: 'integrations.events.groupChangelog',
  },
  {
    id: 'conversation.created' as const,
    label: 'New conversation',
    labelId: 'admin.settings.integrations.slack.eventConversation',
    shortLabel: 'New chat',
    shortLabelId: 'admin.settings.integrations.slack.eventConversationShort',
    description: 'When a customer starts a conversation. Quotes their first message.',
    descriptionId: 'admin.settings.integrations.slack.eventConversationHint',
    group: 'Support',
    groupId: 'integrations.events.groupSupport',
  },
  {
    id: 'message.created' as const,
    label: 'Customer message',
    labelId: 'admin.settings.integrations.slack.eventMessage',
    shortLabel: 'Message',
    shortLabelId: 'admin.settings.integrations.slack.eventMessageShort',
    description:
      'When a customer sends a message. Skipped while their assigned teammate is online.',
    descriptionId: 'admin.settings.integrations.slack.eventMessageHint',
    group: 'Support',
    groupId: 'integrations.events.groupSupport',
  },
]

// ============================================
// Helpers
// ============================================

function useSlackChannels() {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ['slack-channels'],
    queryFn: () => fetchSlackChannelsFn({ data: { force: false } }),
    staleTime: 5 * 60 * 1000, // 5 minutes — matches the server-side cache TTL
    retry: 1,
  })

  const refresh = () => {
    queryClient.fetchQuery({
      queryKey: ['slack-channels'],
      queryFn: () => fetchSlackChannelsFn({ data: { force: true } }),
    })
  }

  return {
    channels: query.data ?? [],
    loading: query.isLoading || query.isFetching,
    error: query.isError ? 'Failed to load channels. Please try again.' : null,
    refresh,
  }
}

// ============================================
// Main Component
// ============================================

export function SlackConfig({
  integrationId,
  initialConfig,
  initialEventMappings,
  notificationChannels: initialChannels,
  enabled,
}: SlackConfigProps) {
  const updateMutation = useUpdateIntegration()
  const intl = useOptionalIntl()
  const {
    channels,
    loading: loadingChannels,
    error: channelError,
    refresh: refreshChannels,
  } = useSlackChannels()
  const boardsQuery = useQuery(adminQueries.boards())
  const boards = (boardsQuery.data ?? []).map((b) => ({ id: b.id, name: b.name }))
  const [integrationEnabled, setIntegrationEnabled] = useState(enabled)

  // Use notificationChannels if available, otherwise fall back to legacy single-channel
  const notificationChannels: NotificationChannel[] = initialChannels?.length
    ? initialChannels
    : initialConfig.channelId
      ? [
          {
            channelId: initialConfig.channelId,
            events: SLACK_EVENT_CONFIG.map((e) => ({
              eventType: e.id,
              enabled: initialEventMappings.find((m) => m.eventType === e.id)?.enabled ?? false,
            })),
            boardIds: null,
          },
        ]
      : []

  const handleEnabledChange = (checked: boolean) => {
    setIntegrationEnabled(checked)
    updateMutation.mutate({ id: integrationId, enabled: checked })
  }

  const saving = updateMutation.isPending

  return (
    <div className="space-y-6">
      {missingSlackScopes(initialConfig.scopes).length > 0 && (
        <div className="rounded-lg border p-4 text-sm">
          <p className="font-medium">
            {intl.formatMessage({
              id: 'admin.settings.integrations.slack.reconnectEnable',
              defaultMessage: 'Reconnect to enable @Quackback',
            })}
          </p>
          <p className="text-muted-foreground">
            {intl.formatMessage({
              id: 'admin.settings.integrations.slack.reconnectHint',
              defaultMessage:
                'Grant the new Slack permissions to use the assistant. Your notifications keep working.',
            })}
          </p>
          <a className="underline" href="/oauth/slack/connect">
            {intl.formatMessage({
              id: 'admin.settings.integrations.slack.reconnect',
              defaultMessage: 'Reconnect Slack',
            })}
          </a>
        </div>
      )}
      <SlackAgentCard />
      {/* Enable/Disable Toggle */}
      <div className="flex items-center justify-between">
        <div>
          <Label htmlFor="enabled-toggle" className="text-base font-medium">
            {intl.formatMessage({
              id: 'admin.settings.integrations.slack.enabled',
              defaultMessage: 'Integration enabled',
            })}
          </Label>
          <p className="text-xs text-muted-foreground">
            {intl.formatMessage({
              id: 'admin.settings.integrations.slack.enabledHint',
              defaultMessage: 'Turn off to pause all Slack features',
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

      {/* Notification Routing */}
      <div className="space-y-3">
        <div>
          <Label className="text-base font-medium">
            {intl.formatMessage({
              id: 'admin.settings.integrations.slack.routing',
              defaultMessage: 'Notification routing',
            })}
          </Label>
          <p className="text-xs text-muted-foreground">
            {intl.formatMessage({
              id: 'admin.settings.integrations.slack.routingHint',
              defaultMessage: 'Choose which events reach each Slack channel',
            })}
          </p>
        </div>

        <NotificationChannelRouter<SlackChannel>
          integrationId={integrationId}
          enabled={integrationEnabled}
          events={SLACK_EVENT_CONFIG}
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

      {/* Saving indicator (for enable/disable toggle) */}
      {saving && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <ArrowPathIcon className="h-4 w-4 animate-spin" />
          <span>
            {intl.formatMessage({
              id: 'admin.settings.integrations.slack.saving',
              defaultMessage: 'Saving...',
            })}
          </span>
        </div>
      )}

      {/* Error message */}
      {updateMutation.isError && (
        <div className="text-sm text-destructive">
          {updateMutation.error?.message || 'Failed to save changes'}
        </div>
      )}
    </div>
  )
}
