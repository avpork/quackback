/**
 * Shared analytics layout constants.
 *
 * Kept free of recharts (and any heavy deps) so both the lazy-loaded chart and
 * the eagerly-rendered page/skeletons can import it without pulling recharts
 * into the page bundle.
 */

/** Hero activity-chart height. The chart, its empty state, and both loading
 *  skeletons share this so the layout never jumps between states. */
import type { IntlShape } from 'react-intl'
import { getChannelDescriptor } from '@/lib/shared/channels'

export const CHART_HEIGHT_CLASS = 'h-[clamp(300px,46vh,520px)]'

/** Display labels for the known conversation arrival channels
 *  (conversations.source). A source outside this map humanizes its key
 *  ('ticket_form' → 'Ticket form'). */
export const CHANNEL_LABELS: Record<string, string> = {
  widget: 'Widget',
  email: 'Email',
  ticket_form: 'Ticket form',
}

export function channelLabel(channel: string): string {
  const descriptor = getChannelDescriptor(channel)
  if (descriptor) return descriptor.label
  return (
    CHANNEL_LABELS[channel] ?? channel.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
  )
}

/** Known channels paint with their `--metric-<channel>` token (channel keys
 *  carry underscores, CSS tokens hyphens); anything else falls back to the
 *  generic chart palette by position. */
export function channelColor(channel: string, index: number): string {
  return channel in CHANNEL_LABELS
    ? `var(--metric-${channel.replace(/_/g, '-')})`
    : `var(--chart-${(index % 5) + 1})`
}

/** A message descriptor whose English sits beside its id, so the repo's
 *  default-messages guard can read it. */
interface DurationMessage {
  id: string
  defaultMessage: string
}

const DURATION_UNDER_MINUTE: DurationMessage = {
  id: 'admin.analytics.duration.underMinute',
  defaultMessage: '<1m',
}
const DURATION_MINUTES: DurationMessage = {
  id: 'admin.analytics.duration.minutes',
  defaultMessage: '{minutes}m',
}
const DURATION_HOURS: DurationMessage = {
  id: 'admin.analytics.duration.hours',
  defaultMessage: '{hours}h',
}
const DURATION_HOURS_MINUTES: DurationMessage = {
  id: 'admin.analytics.duration.hoursMinutes',
  defaultMessage: '{hours}h {minutes}m',
}
const DURATION_DAYS: DurationMessage = {
  id: 'admin.analytics.duration.days',
  defaultMessage: '{days}d',
}

/** The duration with its units in the surrounding locale. Without an intl
 *  (non-component callers) it keeps the English the default message carries. */
function duration(
  intl: IntlShape | undefined,
  message: DurationMessage,
  values?: Record<string, string | number>
): string {
  if (intl) return intl.formatMessage(message, values)
  return message.defaultMessage.replace(/\{(\w+)\}/g, (_, name: string) =>
    values?.[name] === undefined ? '' : String(values[name])
  )
}

/** Compact duration for response-time stat values and tooltip rows
 *  ("45m", "2h 15m", "1.5d"). null (nothing answered in the period) renders
 *  as a hyphen. Pass the surrounding intl to word the units in its locale. */
export function formatResponseTime(minutes: number | null, intl?: IntlShape): string {
  if (minutes == null) return '-'
  if (minutes < 1) return duration(intl, DURATION_UNDER_MINUTE)
  if (minutes < 60) return duration(intl, DURATION_MINUTES, { minutes: Math.round(minutes) })
  if (minutes < 1440) {
    const hours = Math.floor(minutes / 60)
    const minutesWithinHour = Math.round(minutes % 60)
    return minutesWithinHour === 0
      ? duration(intl, DURATION_HOURS, { hours })
      : duration(intl, DURATION_HOURS_MINUTES, { hours, minutes: minutesWithinHour })
  }
  return duration(intl, DURATION_DAYS, { days: (minutes / 1440).toFixed(1) })
}

/** Compact axis variant of `formatResponseTime`: whole hours/days only, so
 *  ticks stay short. */
export function formatAxisDuration(minutes: number, intl?: IntlShape): string {
  if (minutes < 60) return duration(intl, DURATION_MINUTES, { minutes: Math.round(minutes) })
  if (minutes < 1440) return duration(intl, DURATION_HOURS, { hours: Math.round(minutes / 60) })
  return duration(intl, DURATION_DAYS, { days: Math.round(minutes / 1440) })
}

const BUCKET_DAY_OPTIONS: Intl.DateTimeFormatOptions = {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
}

const BUCKET_DAY_FORMATS = new Map<string, Intl.DateTimeFormat>()

function bucketDayFormat(locale: string): Intl.DateTimeFormat {
  let format = BUCKET_DAY_FORMATS.get(locale)
  if (!format) {
    format = new Intl.DateTimeFormat(locale, BUCKET_DAY_OPTIONS)
    BUCKET_DAY_FORMATS.set(locale, format)
  }
  return format
}

/** A daily bucket's label, e.g. "Oct 1" in English, "1 окт." in Russian. The
 *  server buckets by UTC day ("2026-10-01"), so the label is formatted in UTC:
 *  it names the bucket it covers, the same on the server and in every browser.
 *  `locale` is the surrounding intl's locale, so the axis reads in its
 *  language. */
export function formatBucketDay(day: string, locale?: string): string {
  return bucketDayFormat(locale || 'en-US').format(new Date(`${day}T00:00:00Z`))
}
