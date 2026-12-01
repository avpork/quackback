import { describe, it, expect } from 'vitest'
import {
  createDayTracker,
  dayKeyIn,
  previousDayKey,
  dividerKindFor,
  type DaySeparatorOptions,
} from '../date-separators'

// Two messages a real conversation would hold: one late on the 25th UTC, one
// early on the 26th UTC. In Kiritimati (UTC+14) they fall on different days; in
// Los Angeles (UTC-8) they fall on the same day. That pair is the fixture the
// repo's own local-date-hydration test uses, so the zones are proven meaningful.
const LATE_25 = '2026-11-25T23:30:00.000Z'
const EARLY_26 = '2026-11-26T00:30:00.000Z'

const at = (iso: string, timeZone: string, now = iso, classify = true): DaySeparatorOptions => ({
  timeZone,
  now,
  classify,
})

describe('dayKeyIn', () => {
  it('reads the calendar day in the named zone, not UTC', () => {
    expect(dayKeyIn('UTC', LATE_25)).toBe('2026-11-25')
    expect(dayKeyIn('UTC', EARLY_26)).toBe('2026-11-26')
    // UTC+14 has already rolled over to the 26th while UTC is still on the 25th.
    expect(dayKeyIn('Pacific/Kiritimati', LATE_25)).toBe('2026-11-26')
    // UTC-8 is still on the 25th while UTC is already on the 26th.
    expect(dayKeyIn('America/Los_Angeles', EARLY_26)).toBe('2026-11-25')
  })

  it('accepts a Date, a string and a number alike', () => {
    const asDate = new Date(LATE_25)
    expect(dayKeyIn('UTC', asDate)).toBe('2026-11-25')
    expect(dayKeyIn('UTC', asDate.getTime())).toBe('2026-11-25')
  })

  it('returns null for a missing, empty or invalid moment', () => {
    expect(dayKeyIn('UTC', null)).toBeNull()
    expect(dayKeyIn('UTC', undefined)).toBeNull()
    expect(dayKeyIn('UTC', '')).toBeNull()
    expect(dayKeyIn('UTC', 'not a date')).toBeNull()
  })

  it('returns null for a zone Intl rejects rather than throwing', () => {
    expect(dayKeyIn('Not/AZone', LATE_25)).toBeNull()
  })

  it('keys a day with zero-padded fields, so keys sort and compare', () => {
    expect(dayKeyIn('UTC', '2026-01-05T12:00:00.000Z')).toBe('2026-01-05')
  })
})

describe('previousDayKey', () => {
  it('steps back one calendar day', () => {
    expect(previousDayKey('2026-11-26')).toBe('2026-11-25')
    expect(previousDayKey('2026-01-01')).toBe('2025-12-31')
  })

  it('crosses a month and a leap day exactly', () => {
    expect(previousDayKey('2026-03-01')).toBe('2026-02-28')
    expect(previousDayKey('2028-03-01')).toBe('2028-02-29')
  })

  it('returns null for a value that is not a calendar day', () => {
    expect(previousDayKey(null)).toBeNull()
    expect(previousDayKey('')).toBeNull()
    expect(previousDayKey('2026-11')).toBeNull()
    expect(previousDayKey('25/11/2026')).toBeNull()
  })
})

describe('dividerKindFor', () => {
  it('names the current day and the previous one, and leaves the rest dated', () => {
    expect(dividerKindFor('2026-11-26', '2026-11-26', '2026-11-25')).toBe('today')
    expect(dividerKindFor('2026-11-25', '2026-11-26', '2026-11-25')).toBe('yesterday')
    expect(dividerKindFor('2026-11-24', '2026-11-26', '2026-11-25')).toBe('older')
  })

  it('treats every day as older when there is no known today', () => {
    expect(dividerKindFor('2026-11-26', null, null)).toBe('older')
  })
})

describe('createDayTracker', () => {
  it('yields a divider before the first message of each day, and none within a day', () => {
    const track = createDayTracker(at('2026-11-24T12:00:00.000Z', 'UTC'))
    const dividers = [LATE_25, '2026-11-25T23:59:00.000Z', EARLY_26, '2026-11-27T01:00:00.000Z']
      .map((iso) => track(iso))

    expect(dividers[0]).toMatchObject({ dayKey: '2026-11-25', kind: 'older' })
    // Same calendar day as the previous message: no divider.
    expect(dividers[1]).toBeNull()
    // A new day: a divider, keyed by the day.
    expect(dividers[2]).toMatchObject({ dayKey: '2026-11-26', kind: 'older' })
    expect(dividers[3]).toMatchObject({ dayKey: '2026-11-27', kind: 'older' })
  })

  it('keys each divider by its day, so the key is stable as history prepends', () => {
    const track = createDayTracker(at('2026-11-24T12:00:00.000Z', 'UTC'))
    expect(track(LATE_25)?.key).toBe('day-2026-11-25')
  })

  it('calls the viewer day "today" and the one before it "yesterday"', () => {
    const track = createDayTracker(at('2026-11-26T10:00:00.000Z', 'UTC'))
    expect(track(LATE_25)?.kind).toBe('yesterday')
    expect(track('2026-11-26T09:00:00.000Z')?.kind).toBe('today')
  })

  it('dates every day instead of naming it when the viewer day is unknown', () => {
    // `classify: false` is the server/first render: it cannot know the viewer's
    // day, so it must not guess "today" and disagree with the browser.
    const track = createDayTracker(at('2026-11-26T10:00:00.000Z', 'UTC', '2026-11-26T10:00:00.000Z', false))
    expect(track('2026-11-26T09:00:00.000Z')?.kind).toBe('older')
    expect(track(LATE_25)?.kind).toBe('older')
  })

  it('groups by the viewer zone, so the same pair lands together or apart', () => {
    const now = '2026-11-26T12:00:00.000Z'
    // UTC+: the two moments straddle midnight, so each opens its own day.
    const apart = createDayTracker(at(now, 'UTC'))
    expect(apart(LATE_25)).not.toBeNull()
    expect(apart(EARLY_26)).not.toBeNull()

    // Ahead of UTC both have already rolled into the 26th, so they share a day
    // and the second message needs no divider.
    const ahead = createDayTracker(at(now, 'Pacific/Kiritimati'))
    expect(ahead(EARLY_26)).not.toBeNull()
    expect(ahead(LATE_25)).toBeNull()

    // Behind UTC both are still on the 25th, so the same holds.
    const behind = createDayTracker(at(now, 'America/Los_Angeles'))
    expect(behind(EARLY_26)).not.toBeNull()
    expect(behind(LATE_25)).toBeNull()
  })

  it('ignores a message with no usable timestamp instead of opening a day', () => {
    const track = createDayTracker(at('2026-11-26T10:00:00.000Z', 'UTC'))
    expect(track(null)).toBeNull()
    expect(track('garbage')).toBeNull()
    // The invalid moment must not have consumed the day: the next real message
    // still gets its divider.
    expect(track(LATE_25)).toMatchObject({ dayKey: '2026-11-25' })
  })
})
