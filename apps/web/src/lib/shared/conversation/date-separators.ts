/**
 * Day separators for a conversation thread.
 *
 * A long thread shows a time beside every message, but no clue which day a
 * message belongs to. These helpers group a chronological message list into
 * calendar days and describe the divider that belongs above the first message
 * of each day: "Today", "Yesterday", or the date itself.
 *
 * The calendar day is decided in a caller-supplied IANA time zone, so the
 * thread agrees with the viewer's own clock rather than the server's or UTC.
 * The zone comes from `useLocalTimeZone()` (see components/ui/local-date), which
 * mirrors the rest of the app: the first render, on the server and while
 * hydrating, uses UTC, and the render after hydration uses the viewer's zone.
 *
 * Pure and framework-free so the grouping is unit-tested directly and can be
 * shared by the staff thread and the trader/portal thread alike.
 */

/** A moment in any form `Date` accepts. */
export type DaySeparatorMoment = Date | string | number

/** The day a message falls on: "Today", "Yesterday", or an older calendar day. */
export type DayDividerKind = 'today' | 'yesterday' | 'older'

export interface DayDivider {
  /** Stable row key for the virtualizer: one per calendar day. */
  key: string
  /** The calendar day itself, as `YYYY-MM-DD` in the grouping zone. */
  dayKey: string
  kind: DayDividerKind
}

/** The grouping zone and the moment "today" is measured against. */
export interface DaySeparatorOptions {
  /** IANA zone, e.g. "UTC" or "Europe/Moscow". */
  timeZone: string
  /** The instant that counts as now, so "today" is one value per render. */
  now: DaySeparatorMoment
  /**
   * Whether to tell "Today"/"Yesterday" apart from an older date. The first
   * render, on the server and while hydrating, cannot know the viewer's day, so
   * it passes false and every divider carries its date; the render after
   * hydration passes true. Keeping the decision here, rather than comparing the
   * viewer's clock during hydration, is what stops the server's day and the
   * browser's disagreeing across a midnight boundary (React error 418).
   */
  classify: boolean
}

function toDate(moment: DaySeparatorMoment | null | undefined): Date | null {
  if (moment === null || moment === undefined || moment === '') return null
  const parsed = moment instanceof Date ? moment : new Date(moment)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

/**
 * Day-key formatters, one per IANA zone. Building an `Intl.DateTimeFormat` is
 * costly next to using one, and a thread asks for the same zone once per
 * message, so they are kept. The locale is fixed to `en-US` on purpose: the key
 * is internal (never rendered), and pinning it keeps the field order and the
 * digits (ASCII, not a locale's own numbering system) stable, so keys stay
 * comparable across viewers. Registered as content-addressed in the
 * module-state ledger: the formatter is a pure function of the zone.
 */
const dayKeyFormatters = new Map<string, Intl.DateTimeFormat>()

const DAY_KEY_OPTIONS: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}

/** The formatter for `timeZone`, or null for a zone `Intl` rejects. */
function dayKeyFormatter(timeZone: string): Intl.DateTimeFormat | null {
  const cached = dayKeyFormatters.get(timeZone)
  if (cached !== undefined) return cached
  let formatter: Intl.DateTimeFormat
  try {
    formatter = new Intl.DateTimeFormat('en-US', { ...DAY_KEY_OPTIONS, timeZone })
  } catch {
    return null
  }
  dayKeyFormatters.set(timeZone, formatter)
  return formatter
}

/**
 * The calendar day `moment` falls on in `timeZone`, as `YYYY-MM-DD`.
 *
 * Built from `formatToParts` rather than a formatted string, so the key does not
 * depend on the locale's field order. Null for a missing or invalid moment, or a
 * zone `Intl` rejects.
 */
export function dayKeyIn(timeZone: string, moment: DaySeparatorMoment | null | undefined): string | null {
  const date = toDate(moment)
  if (!date) return null
  const formatter = dayKeyFormatter(timeZone)
  if (formatter === null) return null
  const field = (type: Intl.DateTimeFormatPartTypes) =>
    formatter.formatToParts(date).find((p) => p.type === type)?.value
  const [year, month, day] = [field('year'), field('month'), field('day')]
  if (!year || !month || !day) return null
  return `${year}-${month}-${day}`
}

/**
 * The day before `dayKey`, or null when it is not a calendar date.
 *
 * The arithmetic runs on the key's own fields, so it is exact for every zone and
 * unaffected by daylight-saving transitions (no 24-hour subtraction).
 */
export function previousDayKey(dayKey: string | null): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey ?? '')
  if (!match) return null
  const at = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  const before = new Date(at - 24 * 60 * 60 * 1000)
  return before.toISOString().slice(0, 10)
}

/** Which divider a day gets, given the day keys that mean "today" and "yesterday". */
export function dividerKindFor(
  dayKey: string,
  todayKey: string | null,
  yesterdayKey: string | null
): DayDividerKind {
  if (todayKey !== null && dayKey === todayKey) return 'today'
  if (yesterdayKey !== null && dayKey === yesterdayKey) return 'yesterday'
  return 'older'
}

/**
 * A tracker that walks a chronological list and hands back the divider to place
 * before each message: null while a message sits on the same day as the last
 * one, and a divider at every day boundary.
 */
export function createDayTracker(
  options: DaySeparatorOptions
): (moment: DaySeparatorMoment | null | undefined) => DayDivider | null {
  const todayKey = options.classify ? dayKeyIn(options.timeZone, options.now) : null
  const yesterdayKey = previousDayKey(todayKey)
  let lastKey: string | null = null
  return (moment) => {
    const dayKey = dayKeyIn(options.timeZone, moment)
    if (dayKey === null || dayKey === lastKey) return null
    lastKey = dayKey
    return {
      key: `day-${dayKey}`,
      dayKey,
      kind: dividerKindFor(dayKey, todayKey, yesterdayKey),
    }
  }
}
