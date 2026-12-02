import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid } from 'recharts'
import { cn } from '@/lib/shared/utils'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import {
  CHART_HEIGHT_CLASS,
  formatAxisDuration,
  formatBucketDay,
  formatResponseTime,
} from './analytics-constants'
import type { TimeToCloseDay } from '@/lib/server/domains/analytics/time-to-close'

interface AnalyticsTimeToCloseChartProps {
  days: TimeToCloseDay[]
}

/** Median time-to-close per day, bucketed on the close day. Days with no closed
 *  conversation are null, so the line gaps instead of dipping to zero — a gap
 *  day means "nothing closed", not "instant resolution". */
export function AnalyticsTimeToCloseChart({ days }: AnalyticsTimeToCloseChartProps) {
  const intl = useOptionalIntl()
  const chartConfig: ChartConfig = {
    medianMinutes: {
      label: intl.formatMessage({
        id: 'admin.analytics.timeToClose.median',
        defaultMessage: 'Median time to close',
      }),
      color: 'var(--chart-2)',
    },
  }

  if (days.every((d) => d.medianMinutes == null)) {
    return (
      <div
        className={cn(
          'flex items-center justify-center text-sm text-muted-foreground',
          CHART_HEIGHT_CLASS
        )}
      >
        {intl.formatMessage({
          id: 'admin.analytics.timeToClose.empty',
          defaultMessage: 'No conversations closed for this period',
        })}
      </div>
    )
  }

  return (
    <ChartContainer config={chartConfig} className={cn('aspect-auto w-full', CHART_HEIGHT_CLASS)}>
      <AreaChart data={days} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.4} />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tickMargin={10}
          tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
          tickFormatter={(day) => formatBucketDay(day, intl.locale)}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
          tickFormatter={(minutes) => formatAxisDuration(Number(minutes), intl)}
          width={40}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(label) => formatBucketDay(String(label), intl.locale)}
              formatter={(value) => formatResponseTime(Number(value), intl)}
            />
          }
        />
        <Area
          type="monotone"
          dataKey="medianMinutes"
          stroke="var(--color-medianMinutes)"
          fill="var(--color-medianMinutes)"
          fillOpacity={0.25}
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 3, strokeWidth: 0 }}
          connectNulls={false}
        />
      </AreaChart>
    </ChartContainer>
  )
}
