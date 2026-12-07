// @vitest-environment node
/**
 * Spending and renewing the per-conversation AI reply budget.
 *
 * WHY THESE ASSERTIONS. Two properties carry the feature and neither is visible from a single call site:
 *
 *   - the SPEND is one atomic statement that increments and decides the switch together, so a reader never
 *     sees "3 used, still enabled" and lets a fourth answer through;
 *   - turning the assistant back ON renews the allowance, which is the owner's rule ("again, but again for
 *     three questions"). Without it, a teammate's "Turn on AI" would set a flag the budget immediately
 *     silences again - a button that appears to do nothing.
 *
 * The db mock records the SET argument of each write, so the statements themselves are asserted rather than
 * a re-implementation of them.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { ConversationId } from '@quackback/ids'

const CONV = 'conversation_1' as ConversationId

const state = vi.hoisted(() => ({
  /** Rows a `select(...).limit(1)` resolves to. */
  selectRows: [] as unknown[],
  /** Rows an `update(...).returning()` resolves to. */
  updateRows: [] as unknown[],
  /** The SET object of the last update. */
  lastSet: null as Record<string, unknown> | null,
  /** How many updates happened. */
  updates: 0,
}))

vi.mock('@/lib/server/db', () => {
  const selectChain = {
    from: () => selectChain,
    where: () => selectChain,
    limit: async () => state.selectRows,
  }
  const updateChain = {
    set: (values: Record<string, unknown>) => {
      state.lastSet = values
      state.updates += 1
      return updateChain
    },
    where: () => updateChain,
    returning: async () => state.updateRows,
  }
  return {
    db: {
      select: () => selectChain,
      update: () => updateChain,
    },
    conversations: {
      id: 'conversations.id',
      aiDisabled: 'conversations.ai_disabled',
      aiRepliesUsed: 'conversations.ai_replies_used',
      updatedAt: 'conversations.updated_at',
    },
    eq: (a: unknown, b: unknown) => [a, b],
    // A `sql` tag that renders its parts into a string, so a test can assert what a
    // fragment SAYS (which column it increments, what it compares against) instead
    // of merely that one was passed.
    sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({
      __sql: strings.reduce(
        (acc, part, i) => acc + part + (i < values.length ? String(values[i]) : ''),
        ''
      ),
    }),
  }
})

const messenger = vi.hoisted(() => ({ limit: 3 as number | undefined }))
vi.mock('@/lib/server/domains/settings/settings.widget', () => ({
  getMessengerConfig: async () => ({ assistant: { replyLimit: messenger.limit } }),
}))

const logMock = vi.hoisted(() => {
  const child: Record<string, unknown> = {}
  child.child = () => child
  child.info = vi.fn()
  child.warn = vi.fn()
  child.error = vi.fn()
  return { logger: child }
})
vi.mock('@/lib/server/logger', () => logMock)

import { hasAiRepliesLeft, renewAiReplyBudget, spendAiReply } from '../conversation-ai.budget'

beforeEach(() => {
  state.selectRows = []
  state.updateRows = []
  state.lastSet = null
  state.updates = 0
  messenger.limit = 3
})

describe('hasAiRepliesLeft', () => {
  it('is true while the thread has answers left', async () => {
    state.selectRows = [{ used: 2 }]
    expect(await hasAiRepliesLeft(CONV)).toBe(true)
  })

  it('is false once the allowance is spent', async () => {
    state.selectRows = [{ used: 3 }]
    expect(await hasAiRepliesLeft(CONV)).toBe(false)
  })

  it('is false when the limit is zero', async () => {
    messenger.limit = 0
    state.selectRows = [{ used: 0 }]
    expect(await hasAiRepliesLeft(CONV)).toBe(false)
  })

  it('fails OPEN for a conversation that cannot be read', async () => {
    // A missing row is a thread that will not be answered anyway; treating an
    // unreadable row as exhausted would silently stop the assistant for a hiccup.
    state.selectRows = []
    expect(await hasAiRepliesLeft(CONV)).toBe(true)
  })
})

describe('spendAiReply', () => {
  it('increments the counter in SQL rather than reading and writing a number', async () => {
    state.updateRows = [{ used: 1, aiDisabled: false }]
    await spendAiReply(CONV)
    const set = state.lastSet!
    // A returned-count write would be racy under two concurrent answers; the
    // assertion is that the value is a SQL fragment, not a literal.
    expect(set.aiRepliesUsed).toMatchObject({ __sql: expect.stringContaining('+ 1') })
  })

  it('decides the switch from the NEW value, in the same statement', async () => {
    state.updateRows = [{ used: 3, aiDisabled: true }]
    const result = await spendAiReply(CONV)
    expect(result).toMatchObject({ used: 3, limit: 3, exhausted: true })
    const set = state.lastSet!
    // The switch is computed from the same incremented expression, so the two can
    // never disagree about whether this answer was the last one.
    const fragment = (set.aiDisabled as { __sql: string }).__sql
    expect(fragment).toContain('ai_replies_used')
    expect(fragment).toContain('+ 1')
    expect(fragment).toContain('>= 3')
  })

  it('reports not-exhausted while answers remain', async () => {
    state.updateRows = [{ used: 2, aiDisabled: false }]
    expect(await spendAiReply(CONV)).toMatchObject({ used: 2, limit: 3, exhausted: false })
  })

  it('honours a raised limit: the same count is no longer exhausting', async () => {
    messenger.limit = 5
    state.updateRows = [{ used: 3, aiDisabled: false }]
    expect(await spendAiReply(CONV)).toMatchObject({ limit: 5, exhausted: false })
  })

  it('does not throw when the row vanished mid-turn', async () => {
    state.updateRows = []
    expect(await spendAiReply(CONV)).toMatchObject({ used: 0, exhausted: false })
  })
})

describe('renewAiReplyBudget', () => {
  it('clears the switch and resets the counter in one write', async () => {
    await renewAiReplyBudget(CONV)
    expect(state.updates).toBe(1)
    expect(state.lastSet).toMatchObject({ aiDisabled: false, aiRepliesUsed: 0 })
  })
})
