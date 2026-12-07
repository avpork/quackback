/**
 * The per-conversation AI reply budget: spend one answer, and stop when they run out.
 *
 * WHY THIS IS ITS OWN MODULE, beside `conversation-ai.query.ts` (the reader) and `conversation-ai.service.ts`
 * (the teammate's switch). The spend runs on the assistant's answer path, right after a reply has been
 * posted, for BOTH answer sources - the trader's own server (ai.iieasy.ru, `cassandra/cassandra-turn.ts`)
 * and the model turn (`assistant.orchestrator.ts`). Both must spend from one counter, or a thread could take
 * a full allowance from each. Keeping the arithmetic here means neither path owns it and neither can forget it.
 *
 * WHY THE SPEND IS AN ATOMIC INCREMENT rather than read-modify-write. Two customer messages can be answered
 * concurrently, and a read-then-set would let both read "2 used" and both write "3" - spending two answers
 * for one increment. `used = used + 1` in SQL makes every concurrent answer its own increment, and the
 * switch is decided from the same statement's result so no reader sees "3 used, still enabled".
 *
 * WHY EXHAUSTION SETS `ai_disabled`. That column is the switch the whole product already consults: the
 * dispatch site (`shouldConsiderAssistant`), the orchestrator's re-check, and the header button. Turning it
 * on when the budget runs out therefore stops the assistant everywhere at once and flips the button by
 * itself, with no second concept to keep in step. A teammate's "Turn on AI" clears the same flag and resets
 * the counter - which is what grants another round of answers.
 */
import { db, conversations, eq, sql } from '@/lib/server/db'
import type { ConversationId } from '@quackback/ids'
import { logger } from '@/lib/server/logger'
import { normalizeAiReplyLimit, aiRepliesExhausted } from '@/lib/shared/assistant/reply-budget'

const log = logger.child({ component: 'conversation-ai-budget' })

/** The workspace's per-conversation allowance, read from the messenger config. */
async function configuredLimit(): Promise<number> {
  const { getMessengerConfig } = await import('@/lib/server/domains/settings/settings.widget')
  return normalizeAiReplyLimit((await getMessengerConfig()).assistant?.replyLimit)
}

/**
 * The configured allowance, or the default when the settings cannot be read.
 *
 * WHY THIS IS SEPARATE FROM {@link configuredLimit}. That one is the GATE's read, where a workspace whose
 * settings are unreadable should fail the turn rather than answer on a guess. This one is the DISPLAY path -
 * building a conversation DTO for the inbox - where an unreadable settings row must not break the list: the
 * budget is one field on a DTO whose every other value comes from the conversation itself, and a workspace
 * without a settings row (a minimal install, a test fixture, a half-provisioned one) is a real state.
 *
 * The fallback is the same DEFAULT a workspace that never chose a number gets, so the worst case is a count
 * rendered against 3 instead of against a value nobody could read.
 */
export async function readableAiReplyLimit(): Promise<number> {
  try {
    return await configuredLimit()
  } catch {
    return normalizeAiReplyLimit(undefined)
  }
}

/** Answers already delivered in this conversation, or null when there is no such row. */
async function usedReplies(conversationId: ConversationId): Promise<number | null> {
  const [row] = await db
    .select({ used: conversations.aiRepliesUsed })
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .limit(1)
  return row ? row.used : null
}

/**
 * Whether the assistant still has answers to give in this conversation.
 *
 * A TRUE for a conversation that cannot be read, which fails OPEN: a missing row
 * is a thread that will not be answered anyway, and treating an unreadable row as
 * "exhausted" would silently stop the assistant for a database hiccup. The hard
 * stops are the teammate's switch and this budget, not an error path.
 */
export async function hasAiRepliesLeft(conversationId: ConversationId): Promise<boolean> {
  const used = await usedReplies(conversationId)
  if (used === null) return true
  return !aiRepliesExhausted({ used, limit: await configuredLimit() })
}

/**
 * Record that the assistant delivered one answer, silencing the thread when that
 * was its last allowed one.
 *
 * Called AFTER the reply is posted, so a turn that failed to produce an answer
 * never spends budget; an answer the customer actually received is what costs.
 *
 * Returns the post-spend state, so a caller can log it and react to exhaustion.
 */
export async function spendAiReply(conversationId: ConversationId): Promise<{
  used: number
  limit: number
  exhausted: boolean
}> {
  const limit = await configuredLimit()
  // One statement: increment, then decide from the NEW value. `>= limit` after the
  // increment is the exhausted state (used == limit means the allowance is spent).
  const [row] = await db
    .update(conversations)
    .set({
      aiRepliesUsed: sql`${conversations.aiRepliesUsed} + 1`,
      aiDisabled: sql`(${conversations.aiRepliesUsed} + 1) >= ${limit}`,
      updatedAt: new Date(),
    })
    .where(eq(conversations.id, conversationId))
    .returning({ used: conversations.aiRepliesUsed, aiDisabled: conversations.aiDisabled })
  if (!row) {
    log.warn({ conversationId }, 'ai reply spend found no conversation row')
    return { used: 0, limit, exhausted: false }
  }
  log.info(
    { conversationId, used: row.used, limit, exhausted: row.aiDisabled },
    'ai reply budget spent'
  )
  return { used: row.used, limit, exhausted: row.aiDisabled }
}

/**
 * Grant a fresh budget: clear the switch and reset the counter.
 *
 * This is what the header button's "Turn on AI" does, and the reset is the
 * owner's rule ("turn it on again, but again for three questions"). One write, so
 * a reader never sees the switch on while the old count still stands.
 */
export async function renewAiReplyBudget(conversationId: ConversationId): Promise<void> {
  await db
    .update(conversations)
    .set({ aiDisabled: false, aiRepliesUsed: 0, updatedAt: new Date() })
    .where(eq(conversations.id, conversationId))
  log.info({ conversationId }, 'ai reply budget renewed')
}
