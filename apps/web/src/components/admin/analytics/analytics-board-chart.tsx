import { useMemo } from 'react'
import { AnalyticsBarList } from './analytics-bar-list'
import { AnalyticsEmpty } from './analytics-empty'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

interface BoardChartProps {
  data: Array<{ board: string; count: number }>
}

export function AnalyticsBoardChart({ data }: BoardChartProps) {
  const intl = useOptionalIntl()
  const sorted = useMemo(() => [...data].sort((a, b) => b.count - a.count), [data])

  if (sorted.length === 0) {
    return (
      <AnalyticsEmpty messageId="admin.analytics.empty.noData" message="No data for this period" />
    )
  }

  return (
    <AnalyticsBarList
      header={{
        label: intl.formatMessage({
          id: 'admin.analytics.boardChart.board',
          defaultMessage: 'Board',
        }),
        value: intl.formatMessage({ id: 'common.userStats.ideas', defaultMessage: 'Posts' }),
      }}
      rows={sorted.map((item, i) => ({
        // Board names aren't guaranteed unique, so disambiguate with the index.
        key: `${item.board}-${i}`,
        label: item.board,
        value: item.count,
      }))}
    />
  )
}
