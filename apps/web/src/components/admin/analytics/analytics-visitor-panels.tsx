import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { countryName, countryFlag } from '@/lib/shared/country'
import { AnalyticsBarList, type BarListRow } from './analytics-bar-list'
import { AnalyticsEmpty } from './analytics-empty'

type TopBreakdowns = Record<string, Array<{ label: string; count: number }>>

const PANELS: Array<{
  dimension: string
  titleId: string
  title: string
  headerId: string
  header: string
  format?: (label: string) => BarListRow['label']
}> = [
  {
    dimension: 'page',
    titleId: 'admin.analytics.visitors.topPages',
    title: 'Top pages',
    headerId: 'admin.analytics.visitors.page',
    header: 'Page',
  },
  {
    dimension: 'source',
    titleId: 'admin.analytics.visitors.sources',
    title: 'Sources',
    headerId: 'admin.analytics.visitors.source',
    header: 'Source',
  },
  {
    dimension: 'country',
    titleId: 'admin.analytics.visitors.countries',
    title: 'Countries',
    headerId: 'admin.analytics.visitors.country',
    header: 'Country',
    format: (code) => `${countryFlag(code)} ${countryName(code)}`,
  },
  {
    dimension: 'device',
    titleId: 'admin.analytics.visitors.devices',
    title: 'Devices',
    headerId: 'admin.analytics.visitors.device',
    header: 'Device',
  },
  {
    dimension: 'browser',
    titleId: 'admin.analytics.visitors.browsers',
    title: 'Browsers',
    headerId: 'admin.analytics.visitors.browser',
    header: 'Browser',
  },
  {
    dimension: 'os',
    titleId: 'admin.analytics.visitors.operatingSystems',
    title: 'Operating systems',
    headerId: 'admin.analytics.visitors.os',
    header: 'OS',
  },
]

/** The breakdown grid: six visitor-ranked bar lists fed by the rollup
 *  snapshots (top 10 per dimension for the selected period + surface). */
export function AnalyticsVisitorPanels({ top }: { top: TopBreakdowns }) {
  const intl = useOptionalIntl()
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3 md:items-start">
      {PANELS.map(({ dimension, titleId, title, headerId, header, format }) => {
        const rows = top[dimension] ?? []
        return (
          <Card key={dimension}>
            <CardHeader>
              <CardTitle>{intl.formatMessage({ id: titleId, defaultMessage: title })}</CardTitle>
            </CardHeader>
            <CardContent className="max-h-[320px] overflow-y-auto scrollbar-thin">
              {rows.length === 0 ? (
                <AnalyticsEmpty
                  messageId="admin.analytics.noDataForPeriod"
                  message="No data for this period"
                />
              ) : (
                <AnalyticsBarList
                  header={{
                    label: intl.formatMessage({ id: headerId, defaultMessage: header }),
                    value: intl.formatMessage({
                      id: 'admin.analytics.visitors.visitors',
                      defaultMessage: 'Visitors',
                    }),
                  }}
                  rows={rows.map((row) => ({
                    key: row.label,
                    label: format ? format(row.label) : row.label,
                    value: row.count,
                  }))}
                />
              )}
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
