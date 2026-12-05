'use client'

import { useState } from 'react'
import { defineMessage, defineMessages, useIntl, type MessageValue } from 'react-intl'
import { LinkIcon } from '@heroicons/react/24/solid'
import { PortalPageHeader } from '@/components/public/portal-page-header'
import { RowIcon, SettingsList, SettingsListRow } from '@/components/admin/settings/settings-list'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { TimeAgo } from '@/components/ui/time-ago'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import {
  useDisconnectMyConnector,
  useStartMyConnectorAuthorization,
} from '@/lib/client/mutations/connector-user-authorizations'

const m = defineMessages({
  title: { id: 'portal.settings.connections.title', defaultMessage: 'Connections' },
  description: {
    id: 'portal.settings.connections.description',
    // Straight apostrophe, matching the English catalog: the copy-parity guard compares this
    // default against the catalog string word for word, so a typographic apostrophe here fails.
    defaultMessage:
      "Connect your own account to an assistant so its answers describe your data, not someone else's.",
  },
  empty: {
    id: 'portal.settings.connections.empty',
    defaultMessage: 'Nothing to connect yet.',
  },
  connect: { id: 'portal.settings.connections.connect', defaultMessage: 'Connect' },
  reconnect: { id: 'portal.settings.connections.reconnect', defaultMessage: 'Reconnect' },
  disconnect: { id: 'portal.settings.connections.disconnect', defaultMessage: 'Disconnect' },
  connected: { id: 'portal.settings.connections.connected', defaultMessage: 'Connected' },
  notConnected: {
    id: 'portal.settings.connections.notConnected',
    defaultMessage: 'Not connected',
  },
  needsAttention: {
    id: 'portal.settings.connections.needsAttention',
    defaultMessage: 'Needs attention',
  },
  // Messages WITH arguments are `defineMessage<{...}>`: a plain `defineMessages` entry types its
  // values as `{}`, which `formatMessage` then rejects as incompatible with the message's own
  // placeholder.
  connectedOn: defineMessage<{ time: MessageValue }>({
    id: 'portal.settings.connections.connectedOn',
    defaultMessage: 'Connected {time}',
  }),
  connectFailed: {
    id: 'portal.settings.connections.connectFailed',
    defaultMessage: 'Could not start the connection. Try again.',
  },
  disconnectTitle: defineMessage<{ name: MessageValue }>({
    id: 'portal.settings.connections.disconnectTitle',
    defaultMessage: 'Disconnect {name}?',
  }),
  disconnectBody: {
    id: 'portal.settings.connections.disconnectBody',
    defaultMessage:
      'The assistant will stop answering about your data until you connect again. Nobody else is affected.',
  },
})

export interface MyConnectorAuthorization {
  id: string
  name: string
  status: 'connected' | 'error' | 'unconnected'
  lastError: string | null
  /**
   * A Date over the wire from the loader (TanStack serializes it), not a string: typing it as
   * `string` made the loader's value unassignable. `TimeAgo` accepts both.
   */
  connectedAt: Date | string | null
}

/**
 * A person's own connections to the workspace's AI connectors.
 *
 * WHY THIS PAGE EXISTS. An MCP connector's answers are personal: the remote server decides whose
 * account to describe from the bearer token alone, so it needs a token belonging to the person
 * asking. The server side of that was built but nothing called it, which left every trader with no
 * way to connect and the personalization unreachable by the people it is for.
 *
 * Anyone signed in sees this, including a portal user with no team authority. The token is written
 * under the session's own principal - never an id from the request - so the page cannot be used to
 * act as somebody else.
 */
export function MyConnectorConnections({ connectors }: { connectors: MyConnectorAuthorization[] }) {
  const intl = useIntl()
  const startAuthorization = useStartMyConnectorAuthorization()
  const disconnect = useDisconnectMyConnector()
  const [pendingDisconnect, setPendingDisconnect] = useState<MyConnectorAuthorization | null>(null)
  const [failed, setFailed] = useState(false)

  const begin = (id: string) => {
    setFailed(false)
    startAuthorization.mutate(id, {
      onSuccess: (result) => {
        if (result.authorizationUrl) {
          // The remote server's own sign-in page has to be shown by the browser.
          window.location.assign(result.authorizationUrl)
          return
        }
        setFailed(true)
      },
      onError: () => setFailed(true),
    })
  }

  return (
    <div className="space-y-6">
      <PortalPageHeader
        icon={LinkIcon}
        title={intl.formatMessage(m.title)}
        description={intl.formatMessage(m.description)}
        animate
      />

      {failed && <p className="text-sm text-destructive">{intl.formatMessage(m.connectFailed)}</p>}

      <div className="overflow-hidden rounded-xl border border-border/50 bg-card shadow-sm">
        {connectors.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm text-muted-foreground">
            {intl.formatMessage(m.empty)}
          </p>
        ) : (
          <SettingsList>
            {connectors.map((connector) => {
              const isConnected = connector.status === 'connected'
              const needsAttention = connector.status === 'error'
              return (
                <SettingsListRow
                  key={connector.id}
                  leading={<RowIcon icon={LinkIcon} />}
                  title={connector.name}
                  meta={
                    isConnected && connector.connectedAt
                      ? intl.formatMessage(m.connectedOn, {
                          time: <TimeAgo date={connector.connectedAt} />,
                        })
                      : needsAttention && connector.lastError
                        ? // The server's own message explains WHY; nothing else can.
                          connector.lastError
                        : intl.formatMessage(m.notConnected)
                  }
                  wrapMeta={needsAttention}
                  badges={
                    isConnected ? (
                      <Badge variant="secondary" size="sm">
                        {intl.formatMessage(m.connected)}
                      </Badge>
                    ) : needsAttention ? (
                      <Badge variant="destructive" size="sm">
                        {intl.formatMessage(m.needsAttention)}
                      </Badge>
                    ) : undefined
                  }
                  trailing={
                    <Button
                      type="button"
                      size="sm"
                      variant={isConnected ? 'outline' : 'default'}
                      disabled={startAuthorization.isPending}
                      onClick={() => begin(connector.id)}
                    >
                      {intl.formatMessage(isConnected ? m.reconnect : m.connect)}
                    </Button>
                  }
                  actions={
                    isConnected || needsAttention
                      ? [
                          {
                            label: intl.formatMessage(m.disconnect),
                            destructive: true,
                            onSelect: () => setPendingDisconnect(connector),
                          },
                        ]
                      : undefined
                  }
                  actionsLabel={connector.name}
                />
              )
            })}
          </SettingsList>
        )}
      </div>

      <ConfirmDialog
        open={pendingDisconnect !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDisconnect(null)
        }}
        title={intl.formatMessage(m.disconnectTitle, { name: pendingDisconnect?.name ?? '' })}
        description={intl.formatMessage(m.disconnectBody)}
        confirmLabel={intl.formatMessage(m.disconnect)}
        variant="destructive"
        isPending={disconnect.isPending}
        onConfirm={() => {
          if (!pendingDisconnect) return
          disconnect.mutate(pendingDisconnect.id, { onSettled: () => setPendingDisconnect(null) })
        }}
      />
    </div>
  )
}
