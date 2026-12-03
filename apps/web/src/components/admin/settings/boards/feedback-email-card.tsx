/**
 * Feedback's email (comments, status changes and mentions on posts people
 * follow) has no settings of its own; this card only says which address it
 * comes from, as the Changelog and Status pages do.
 */
import { SettingsCard } from '@/components/admin/settings/settings-card'
import { SettingRows } from '@/components/admin/settings/setting-row'
import { SurfaceSenderRow, useSurfaceSender } from '@/components/admin/channels/surface-sender-row'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

export function FeedbackEmailCard() {
  const intl = useOptionalIntl()
  if (!useSurfaceSender('feedback')) return null
  return (
    <SettingsCard
      title={intl.formatMessage({ id: 'widget.tickets.new.email', defaultMessage: 'Email' })}
      description={intl.formatMessage({
        id: 'admin.settings.boards.feedbackEmail.description',
        defaultMessage: 'Updates to people who follow a post.',
      })}
    >
      <SettingRows>
        <SurfaceSenderRow surface="feedback" />
      </SettingRows>
    </SettingsCard>
  )
}
