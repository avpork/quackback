/**
 * Preset vocabularies.
 *
 * `labelId` names the catalog key and `label` repeats its English, which is this
 * repo's convention: an English page renders from the code and the
 * default-messages gate compares the two word for word. The `*Id` + English pair
 * is also what that gate looks for, so these nine strings are verified like any
 * other.
 *
 * Keys are `portal.*` because the public feedback filters render the same presets
 * (`components/public/feedback/filter-pill-groups.tsx`), and the
 * portal-message-coverage gate allows only portal./widget./helpAskAi./ui./common./
 * files. in the portal's source tree.
 */
export const VOTE_THRESHOLDS = [
  { value: 5, labelId: 'portal.filters.votes5', label: '5+ votes' },
  { value: 10, labelId: 'portal.filters.votes10', label: '10+ votes' },
  { value: 25, labelId: 'portal.filters.votes25', label: '25+ votes' },
  { value: 50, labelId: 'portal.filters.votes50', label: '50+ votes' },
  { value: 100, labelId: 'portal.filters.votes100', label: '100+ votes' },
] as const

export const DATE_PRESETS = [
  { value: 'today', labelId: 'portal.filters.today', label: 'Today', daysAgo: 0 },
  { value: '7days', labelId: 'portal.filters.last7Days', label: 'Last 7 days', daysAgo: 7 },
  { value: '30days', labelId: 'portal.filters.last30Days', label: 'Last 30 days', daysAgo: 30 },
  { value: '90days', labelId: 'portal.filters.last90Days', label: 'Last 90 days', daysAgo: 90 },
] as const

/**
 * Comment-count thresholds. Admin-only (the public filters cap at votes), but kept
 * beside the others so the two vocabularies read alike.
 */
export const COMMENT_THRESHOLDS = [
  { value: 1, labelId: 'portal.filters.comments1', label: '1+ comments' },
  { value: 5, labelId: 'portal.filters.comments5', label: '5+ comments' },
  { value: 10, labelId: 'portal.filters.comments10', label: '10+ comments' },
  { value: 25, labelId: 'portal.filters.comments25', label: '25+ comments' },
  { value: 50, labelId: 'portal.filters.comments50', label: '50+ comments' },
] as const

export type DatePresetValue = (typeof DATE_PRESETS)[number]['value']

/**
 * Format a Date as YYYY-MM-DD from its local calendar fields.
 *
 * Deliberately not `toIsoDateOnly`, which serializes through UTC. A preset is a
 * calendar range someone picked in their own timezone, so both the arithmetic
 * and the formatting have to stay local. Routing it through UTC shifts the
 * result a day forward for negative offsets in the evening, and a day back for
 * positive offsets in the morning.
 */
function toLocalIsoDateOnly(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getDateFromDaysAgo(days: number): string {
  const date = new Date()
  // Normalize before subtracting so the result is a whole number of calendar
  // days back from today, independent of the current time of day.
  date.setHours(0, 0, 0, 0)
  if (days > 0) {
    date.setDate(date.getDate() - days)
  }
  return toLocalIsoDateOnly(date)
}
