import { describe, it, expect } from 'vitest'
import type { ConversationMessageId } from '@quackback/ids'
import type { AgentConversationMessageDTO } from '@/lib/shared/conversation/types'
import { buildAdminConversationRows } from '../admin-conversation-rows'

const msg = (id: string) => ({ id }) as unknown as AgentConversationMessageDTO
const msgAt = (id: string, createdAt: string) =>
  ({ id, createdAt }) as unknown as AgentConversationMessageDTO

describe('buildAdminConversationRows', () => {
  it('returns an empty-state row when there are no messages', () => {
    const rows = buildAdminConversationRows({
      messages: [],
      hasMoreOlder: false,
      firstUnreadId: null,
      showSeen: false,
      showTyping: false,
    })
    expect(rows.map((r) => r.type)).toEqual(['empty'])
  })

  it('prepends load-older and keys messages by id, in order', () => {
    const rows = buildAdminConversationRows({
      messages: [msg('conversation_msg_a'), msg('conversation_msg_b')],
      hasMoreOlder: true,
      firstUnreadId: null,
      showSeen: false,
      showTyping: false,
    })
    expect(rows.map((r) => r.key)).toEqual([
      'load-older',
      'conversation_msg_a',
      'conversation_msg_b',
    ])
  })

  it('inserts the unread divider immediately before the first unread message', () => {
    const rows = buildAdminConversationRows({
      messages: [msg('m1'), msg('m2'), msg('m3')],
      hasMoreOlder: false,
      firstUnreadId: 'm2' as ConversationMessageId,
      showSeen: false,
      showTyping: false,
    })
    expect(rows.map((r) => r.key)).toEqual(['m1', 'unread', 'm2', 'm3'])
  })

  it('orders the full set: load-older, unread, messages, seen, typing', () => {
    const rows = buildAdminConversationRows({
      messages: [msg('m1'), msg('m2')],
      hasMoreOlder: true,
      firstUnreadId: 'm1' as ConversationMessageId,
      showSeen: true,
      showTyping: true,
    })
    expect(rows.map((r) => r.key)).toEqual(['load-older', 'unread', 'm1', 'm2', 'seen', 'typing'])
  })

  // CF3: threads each message's derived block state through so
  // AgentMessageBubble can render an answered/superseded block as resolved
  // instead of always implying it's still live.
  describe('blockStates', () => {
    it('sets blockState from the map when a message id is present', () => {
      const rows = buildAdminConversationRows({
        messages: [msg('m1'), msg('m2')],
        hasMoreOlder: false,
        firstUnreadId: null,
        showSeen: false,
        showTyping: false,
        blockStates: new Map([
          ['m1', 'chosen'],
          ['m2', 'superseded'],
        ]),
      })
      const byKey = Object.fromEntries(
        rows.filter((r) => r.type === 'message').map((r) => [r.key, r.blockState])
      )
      expect(byKey).toEqual({ m1: 'chosen', m2: 'superseded' })
    })

    it('leaves blockState undefined for a message the map has no entry for', () => {
      const rows = buildAdminConversationRows({
        messages: [msg('m1')],
        hasMoreOlder: false,
        firstUnreadId: null,
        showSeen: false,
        showTyping: false,
        blockStates: new Map(),
      })
      expect(rows.find((r) => r.key === 'm1')).toMatchObject({ blockState: undefined })
    })

    it('leaves blockState undefined when no map is passed at all', () => {
      const rows = buildAdminConversationRows({
        messages: [msg('m1')],
        hasMoreOlder: false,
        firstUnreadId: null,
        showSeen: false,
        showTyping: false,
      })
      expect(rows.find((r) => r.key === 'm1')).toMatchObject({ blockState: undefined })
    })
  })

  // The day separator is opt-in: without `daySeparators` the row list is exactly
  // what it was before the feature, so every existing fixture stays valid.
  describe('daySeparators', () => {
    const daySeparators = {
      timeZone: 'UTC',
      now: '2026-11-26T12:00:00.000Z',
      classify: true,
    }

    it('leaves the row list untouched when daySeparators is omitted', () => {
      const rows = buildAdminConversationRows({
        messages: [msgAt('m1', '2026-11-25T10:00:00.000Z'), msgAt('m2', '2026-11-26T10:00:00.000Z')],
        hasMoreOlder: false,
        firstUnreadId: null,
        showSeen: false,
        showTyping: false,
      })
      expect(rows.map((r) => r.key)).toEqual(['m1', 'm2'])
    })

    it('inserts one divider before the first message of each day', () => {
      const rows = buildAdminConversationRows({
        messages: [
          msgAt('m1', '2026-11-25T10:00:00.000Z'),
          msgAt('m2', '2026-11-26T10:00:00.000Z'),
          msgAt('m3', '2026-11-26T18:00:00.000Z'),
        ],
        hasMoreOlder: false,
        firstUnreadId: null,
        showSeen: false,
        showTyping: false,
        daySeparators,
      })
      expect(rows.map((r) => r.key)).toEqual([
        'day-2026-11-25',
        'm1',
        'day-2026-11-26',
        'm2',
        'm3',
      ])
      expect(rows.filter((r) => r.type === 'day-divider').map((r) => r.kind)).toEqual([
        'yesterday',
        'today',
      ])
    })

    it('places the day divider above the unread divider for the same message', () => {
      const rows = buildAdminConversationRows({
        messages: [msgAt('m1', '2026-11-26T10:00:00.000Z')],
        hasMoreOlder: false,
        firstUnreadId: 'm1' as ConversationMessageId,
        showSeen: false,
        showTyping: false,
        daySeparators,
      })
      // The day is the outer grouping; "New" stays hard against its message.
      expect(rows.map((r) => r.key)).toEqual(['day-2026-11-26', 'unread', 'm1'])
    })

    it('does not name a day when the viewer day is unknown (first render)', () => {
      const rows = buildAdminConversationRows({
        messages: [msgAt('m1', '2026-11-26T10:00:00.000Z')],
        hasMoreOlder: false,
        firstUnreadId: null,
        showSeen: false,
        showTyping: false,
        daySeparators: { ...daySeparators, classify: false },
      })
      expect(rows.find((r) => r.type === 'day-divider')).toMatchObject({
        kind: 'older',
        dayKey: '2026-11-26',
      })
    })
  })
})
