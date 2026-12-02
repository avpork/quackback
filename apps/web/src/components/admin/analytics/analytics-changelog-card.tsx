import { AnalyticsBarList } from './analytics-bar-list'
import { AnalyticsEmpty } from './analytics-empty'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

interface ChangelogCardProps {
  topEntries: Array<{ id: string; title: string; viewCount: number }>
}

export function AnalyticsChangelogCard({ topEntries }: ChangelogCardProps) {
  const intl = useOptionalIntl()
  if (topEntries.length === 0) {
    return (
      <AnalyticsEmpty
        messageId="admin.analytics.changelog.empty"
        message="No changelog entries yet"
      />
    )
  }

  return (
    <AnalyticsBarList
      header={{
        label: intl.formatMessage({
          id: 'admin.analytics.changelog.entry',
          defaultMessage: 'Entry',
        }),
        value: intl.formatMessage({
          id: 'admin.analytics.changelog.views',
          defaultMessage: 'Views',
        }),
      }}
      rows={topEntries.map((entry) => ({
        key: entry.id,
        label: entry.title,
        value: entry.viewCount,
      }))}
    />
  )
}
