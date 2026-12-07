// @vitest-environment node
/**
 * The per-conversation AI switch: the reader and the surface rule.
 *
 * WHY THE READER IS TESTED SEPARATELY. It is the check the orchestrator trusts on every widget message,
 * so its easy mistakes all matter:
 *   - treating a missing row as "silenced" (a deleted thread would then answer nothing, silently),
 *   - letting a `workflow_step` be silenced, which would override a graph the workspace configured,
 *   - and reading a SPENT REPLY BUDGET as "may still answer", which would let a thread exceed the
 *     allowance the workspace set.
 *
 * The db mock serves both the switch read (`conversations.aiDisabled`) and the budget read
 * (`conversations.aiRepliesUsed`), and the messenger config is stubbed per test because the budget's limit
 * comes from it.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { ConversationId } from '@quackback/ids'

const CONV = 'conversation_1' as ConversationId

// The db module is mocked at its own boundary, and the mock PROJECTS the way Drizzle
// does: `select({ used: conversations.aiRepliesUsed })` must hand the caller a row
// keyed `used`, not `aiRepliesUsed`. Without the projection the module's read of
// `row.used` is undefined, every count resolves to zero, and the budget looks
// unlimited no matter what the test seeds - which is exactly how a mock stops testing
// the thing it was written for.
const rows = vi.hoisted(() => ({ value: [] as unknown[] }))
vi.mock('@/lib/server/db', () => {
  const conversations = {
    id: 'conversations.id',
    aiDisabled: 'conversations.ai_disabled',
    aiRepliesUsed: 'conversations.ai_replies_used',
  }
  /** The source-row property a selected column expression refers to. */
  const sourceKeyOf = (expression: unknown) =>
    Object.keys(conversations).find(
      (key) => conversations[key as keyof typeof conversations] === expression
    )
  const chain = (shape?: Record<string, unknown>) => {
    const self = {
      from: () => self,
      where: () => self,
      limit: async () => {
        if (!shape) return rows.value
        // Project each selected key from the row it refers to.
        return rows.value.map((row) => {
          const out: Record<string, unknown> = {}
          for (const [outKey, expression] of Object.entries(shape)) {
            const source = sourceKeyOf(expression)
            out[outKey] = source ? (row as Record<string, unknown>)[source] : undefined
          }
          return out
        })
      },
    }
    return self
  }
  return {
    db: { select: (shape?: Record<string, unknown>) => chain(shape) },
    conversations,
    eq: (a: unknown, b: unknown) => [a, b],
  }
})

/** The workspace's configured allowance, per test. */
const messenger = vi.hoisted(() => ({ limit: 3 as number | undefined }))
vi.mock('@/lib/server/domains/settings/settings.widget', () => ({
  getMessengerConfig: async () => ({ assistant: { replyLimit: messenger.limit } }),
}))

// The budget gate logs its refusal; mocked so this file does not depend on the
// logger's own graph (it binds the process role and reads process.env).
const loggerMock = vi.hoisted(() => {
  const child: Record<string, unknown> = {}
  child.child = () => child
  child.info = vi.fn()
  child.warn = vi.fn()
  child.error = vi.fn()
  return { logger: child }
})
vi.mock('@/lib/server/logger', () => loggerMock)

import {
  isAssistantSilencedFor,
  isConversationAiDisabled,
  maySpendAiReply,
} from '../conversation-ai.query'

beforeEach(() => {
  rows.value = []
  messenger.limit = 3
})

describe('isConversationAiDisabled', () => {
  it('reports true only when the column is exactly true', async () => {
    rows.value = [{ aiDisabled: true }]
    expect(await isConversationAiDisabled(CONV)).toBe(true)
  })

  it('reports false when the column is false', async () => {
    rows.value = [{ aiDisabled: false }]
    expect(await isConversationAiDisabled(CONV)).toBe(false)
  })

  it('reports null for a conversation that does not exist', async () => {
    // Null, NOT false: a caller must be able to tell "no such thread" from "answering".
    rows.value = []
    expect(await isConversationAiDisabled(CONV)).toBeNull()
  })

  it('does not read a non-true value as silenced', async () => {
    // A row from an older build, or a driver that hands back a string, must keep answering: the switch
    // may only ever silence on a genuine true.
    rows.value = [{ aiDisabled: undefined }]
    expect(await isConversationAiDisabled(CONV)).toBe(false)
    rows.value = [{ aiDisabled: 'true' }]
    expect(await isConversationAiDisabled(CONV)).toBe(false)
  })
})

describe('isAssistantSilencedFor', () => {
  it('silences the widget surface when the switch is on', async () => {
    rows.value = [{ aiDisabled: true, aiRepliesUsed: 0 }]
    expect(await isAssistantSilencedFor(CONV, 'widget')).toBe(true)
  })

  it('never silences a workflow_step, whatever the switch says', async () => {
    // A graph that explicitly asked for the assistant is the workspace's own choice; the per-thread switch
    // governs the automatic answering and must not override it.
    rows.value = [{ aiDisabled: true, aiRepliesUsed: 0 }]
    expect(await isAssistantSilencedFor(CONV, 'workflow_step')).toBe(false)
  })

  it('keeps answering when no row matched, on either surface', async () => {
    rows.value = []
    expect(await isAssistantSilencedFor(CONV, 'widget')).toBe(false)
    expect(await isAssistantSilencedFor(CONV, 'workflow_step')).toBe(false)
  })

  it('keeps answering while the switch is off, whatever the counter says', async () => {
    // The switch is the ONLY thing this reader decides on: it runs on every customer
    // message, so it must not pay for the workspace's configured limit. The counter is
    // resolved by `maySpendAiReply`, covered in the next block.
    rows.value = [{ aiDisabled: false, aiRepliesUsed: 2 }]
    expect(await isAssistantSilencedFor(CONV, 'widget')).toBe(false)
    rows.value = [{ aiDisabled: false, aiRepliesUsed: 3 }]
    expect(await isAssistantSilencedFor(CONV, 'widget')).toBe(false)
    rows.value = [{ aiDisabled: false, aiRepliesUsed: 99 }]
    expect(await isAssistantSilencedFor(CONV, 'widget')).toBe(false)
  })

  it('never silences a workflow_step, whatever the switch says', async () => {
    rows.value = [{ aiDisabled: true, aiRepliesUsed: 99 }]
    expect(await isAssistantSilencedFor(CONV, 'workflow_step')).toBe(false)
  })
})

describe('maySpendAiReply', () => {
  it('allows a spend while the thread has answers left', async () => {
    rows.value = [{ aiDisabled: false, aiRepliesUsed: 2 }]
    expect(await maySpendAiReply(CONV)).toBe(true)
  })

  it('refuses once the allowance is spent, even with the switch off', async () => {
    // The case the switch cannot express: an admin LOWERED the limit below what this
    // thread already spent, so no write happened and the switch is still false while
    // the thread is over budget.
    rows.value = [{ aiDisabled: false, aiRepliesUsed: 3 }]
    expect(await maySpendAiReply(CONV)).toBe(false)
  })

  it('honours a limit an admin raised: more answers become available again', async () => {
    rows.value = [{ aiDisabled: false, aiRepliesUsed: 3 }]
    messenger.limit = 5
    expect(await maySpendAiReply(CONV)).toBe(true)
  })

  it('fails OPEN for a conversation that cannot be read', async () => {
    // A missing row is a thread that will not be answered anyway; refusing here
    // would silently stop the assistant for a database hiccup.
    rows.value = []
    expect(await maySpendAiReply(CONV)).toBe(true)
  })
})
