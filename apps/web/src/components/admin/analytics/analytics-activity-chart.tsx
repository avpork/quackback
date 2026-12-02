import { AnalyticsAreaChart } from './analytics-area-chart'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import type { MetricKey } from './analytics-summary-cards'

interface ActivityChartProps {
  dailyStats: Array<{ date: string; posts: number; votes: number; comments: number; users: number }>
  activeMetric: MetricKey
}

/** The plotted field, colour token and copy id per metric. `label` is the
 *  metric's English, kept beside `labelId` so the repo's default-messages guard
 *  can read it; the chart formats it in the surrounding locale. */
const CHART_BINDINGS: Record<
  MetricKey,
  { dataKey: string; metric: string; labelId: string; label: string }
> = {
  posts: { dataKey: 'posts', metric: 'posts', labelId: 'common.userStats.ideas', label: 'Posts' },
  votes: { dataKey: 'votes', metric: 'votes', labelId: 'common.userStats.votes', label: 'Votes' },
  // The metric key is 'postComments' but the daily rows and the color token
  // are both named 'comments'.
  postComments: {
    dataKey: 'comments',
    metric: 'comments',
    labelId: 'common.userStats.comments',
    label: 'Comments',
  },
  users: { dataKey: 'users', metric: 'users', labelId: 'admin.nav.users', label: 'Users' },
}

export function AnalyticsActivityChart({ dailyStats, activeMetric }: ActivityChartProps) {
  const intl = useOptionalIntl()
  const { dataKey, metric, labelId, label } = CHART_BINDINGS[activeMetric]
  return (
    <AnalyticsAreaChart
      data={dailyStats}
      dataKey={dataKey}
      label={intl.formatMessage({ id: labelId, defaultMessage: label })}
      metric={metric}
    />
  )
}
