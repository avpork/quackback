import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { AnalyticsMetricStrip } from './analytics-metric-strip'

export type MetricKey = 'posts' | 'votes' | 'postComments' | 'users'

export const METRICS: Array<{ key: MetricKey; labelId: string; label: string; color: string }> = [
  { key: 'posts', labelId: 'common.userStats.ideas', label: 'Posts', color: 'var(--metric-posts)' },
  { key: 'votes', labelId: 'common.userStats.votes', label: 'Votes', color: 'var(--metric-votes)' },
  {
    key: 'postComments',
    labelId: 'common.userStats.comments',
    label: 'Comments',
    color: 'var(--metric-comments)',
  },
  { key: 'users', labelId: 'admin.nav.users', label: 'Users', color: 'var(--metric-users)' },
]

interface MetricBarProps {
  summary: {
    posts: { total: number; delta: number }
    votes: { total: number; delta: number }
    postComments: { total: number; delta: number }
    users: { total: number; delta: number }
  }
  activeMetric: MetricKey
  onMetricChange: (key: MetricKey) => void
}

export function AnalyticsSummaryCards({ summary, activeMetric, onMetricChange }: MetricBarProps) {
  const intl = useOptionalIntl()
  return (
    <AnalyticsMetricStrip
      items={METRICS.map(({ key, labelId, label, color }) => ({
        key,
        label: intl.formatMessage({ id: labelId, defaultMessage: label }),
        color,
        value: summary[key].total,
        delta: summary[key].delta,
      }))}
      activeKey={activeMetric}
      onChange={(key) => onMetricChange(key as MetricKey)}
      gridClassName="grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x"
    />
  )
}
