import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { AnalyticsMetricStrip } from './analytics-metric-strip'

export type VisitorMetricKey = 'visitors' | 'pageviews' | 'visits'

export const VISITOR_METRICS: Array<{
  key: VisitorMetricKey
  labelId: string
  label: string
  color: string
  /** Field name in the daily-stats rows the chart plots. */
  dataKey: 'uniqueVisitors' | 'pageviews' | 'visits'
}> = [
  {
    key: 'visitors',
    labelId: 'admin.analytics.visitors.unique',
    label: 'Unique visitors',
    color: 'var(--metric-visitors)',
    dataKey: 'uniqueVisitors',
  },
  {
    key: 'pageviews',
    labelId: 'admin.analytics.visitors.pageviews',
    label: 'Pageviews',
    color: 'var(--metric-pageviews)',
    dataKey: 'pageviews',
  },
  {
    key: 'visits',
    labelId: 'admin.analytics.visitors.visits',
    label: 'Visits',
    color: 'var(--metric-visits)',
    dataKey: 'visits',
  },
]

interface VisitorCardsProps {
  totals: Record<VisitorMetricKey, { current: number; delta: number | null }>
  activeMetric: VisitorMetricKey
  onMetricChange: (key: VisitorMetricKey) => void
}

/** The visitor metric strip: same chart-tab interaction as the Overview. */
export function AnalyticsVisitorCards({ totals, activeMetric, onMetricChange }: VisitorCardsProps) {
  const intl = useOptionalIntl()
  return (
    <AnalyticsMetricStrip
      items={VISITOR_METRICS.map(({ key, labelId, label, color }) => ({
        key,
        label: intl.formatMessage({ id: labelId, defaultMessage: label }),
        color,
        value: totals[key].current,
        delta: totals[key].delta,
      }))}
      activeKey={activeMetric}
      onChange={(key) => onMetricChange(key as VisitorMetricKey)}
      gridClassName="grid-cols-3 divide-x"
    />
  )
}
