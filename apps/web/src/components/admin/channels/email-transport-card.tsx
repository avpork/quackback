import { useQuery } from '@tanstack/react-query'
import { SettingsCard } from '@/components/admin/settings/settings-card'
import { SettingRow, SettingRows } from '@/components/admin/settings/setting-row'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { channelSettingsQueries } from '@/lib/client/queries/channel-settings'

function TransportValue({ children }: { children: string }) {
  return <span className="text-sm">{children}</span>
}

/** Provider names stay as the provider writes them; only the unset case is copy. */
const OUTBOUND_LABEL = {
  ses: { label: 'Amazon SES' },
  smtp: { label: 'SMTP' },
  resend: { label: 'Resend' },
  console: { labelId: 'admin.channels.notConfigured', label: 'Not configured' },
} as const

/**
 * Read-only env probe: outbound provider, from-address, inbound domain. Shown
 * only where the server is the workspace's own: on one shared by many
 * workspaces these describe the platform, which is not theirs to set up.
 */
export function EmailTransportCard() {
  const intl = useOptionalIntl()
  const { data } = useQuery(channelSettingsQueries.emailStatus())

  if (!data?.ownServer) return null

  const outbound = OUTBOUND_LABEL[data.provider]
  const outboundLabel =
    'labelId' in outbound
      ? intl.formatMessage({ id: outbound.labelId, defaultMessage: outbound.label })
      : outbound.label

  return (
    <SettingsCard
      title={intl.formatMessage({ id: 'admin.channels.transport', defaultMessage: 'Transport' })}
      description={intl.formatMessage({
        id: 'admin.channels.transportDescription',
        defaultMessage: 'How this server sends and receives email.',
      })}
    >
      <SettingRows>
        <SettingRow
          label={intl.formatMessage({
            id: 'admin.channels.outboundEmail',
            defaultMessage: 'Outbound email',
          })}
          control={<TransportValue>{outboundLabel}</TransportValue>}
        />
        <SettingRow
          label={intl.formatMessage({
            id: 'admin.channels.fromAddress',
            defaultMessage: 'From address',
          })}
          control={
            <TransportValue>
              {data.fromAddress ??
                intl.formatMessage({ id: 'admin.channels.notSet', defaultMessage: 'Not set' })}
            </TransportValue>
          }
        />
        <SettingRow
          label={intl.formatMessage({
            id: 'admin.channels.inboundReplies',
            defaultMessage: 'Inbound replies',
          })}
          control={
            <TransportValue>
              {data.inboundConfigured
                ? (data.inboundDomain ??
                  intl.formatMessage({
                    id: 'admin.channels.configured',
                    defaultMessage: 'Configured',
                  }))
                : intl.formatMessage({
                    id: 'admin.channels.notConfigured',
                    defaultMessage: 'Not configured',
                  })}
            </TransportValue>
          }
        />
        <SettingRow
          label={intl.formatMessage({
            id: 'admin.channels.customSendingDomains',
            defaultMessage: 'Custom sending domains',
          })}
          control={
            <TransportValue>
              {data.customDomains === 'available'
                ? intl.formatMessage({
                    id: 'admin.channels.available',
                    defaultMessage: 'Available',
                  })
                : intl.formatMessage({
                    id: 'admin.channels.notAvailable',
                    defaultMessage: 'Not available',
                  })}
            </TransportValue>
          }
        />
      </SettingRows>
    </SettingsCard>
  )
}
