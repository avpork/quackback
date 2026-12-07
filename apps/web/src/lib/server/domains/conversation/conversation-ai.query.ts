/**
 * Reading the per-conversation AI state: the teammate's switch, and the reply budget.
 *
 * WHY THIS IS ITS OWN MODULE, separate from `conversation-ai.service.ts` (the write path). The reader is
 * called from the assistant orchestrator, which runs on every widget message; the writer is called only
 * when a teammate presses the header button. Keeping them apart lets the orchestrator import a module
 * whose only dependency is the database, instead of dragging the service's graph (DTO building,
 * visibility checks, realtime publishing) onto the hot path.
 *
 * WHY THE SWITCH IS NOT READ WITH THE BUDGET. The switch is checked on EVERY customer message, so it must
 * stay one indexed row read; resolving the budget needs the workspace's configured limit, which is a second
 * read that only the paths already holding that config should pay. `maySpendAiReply` below is that second
 * check, called by the assistant gates after they have read the config for their own reasons.
 */
import { db, conversations, eq } from '@/lib/server/db'
import type { ConversationId } from '@quackback/ids'
import { logger } from '@/lib/server/logger'

const log = logger.child({ component: 'conversation-ai-query' })

/**
 * Whether the assistant is silenced for this conversation.
 *
 * Returns null when the conversation does not exist, so a caller can tell "no such thread" apart from
 * "answering". Callers must compare against `true` rather than test truthiness: a null for a missing row
 * must never be read as "silenced", or a deleted thread would answer nothing.
 */
export async function isConversationAiDisabled(
  conversationId: ConversationId
): Promise<boolean | null> {
  const [row] = await db
    .select({ aiDisabled: conversations.aiDisabled })
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .limit(1)
  return row ? row.aiDisabled === true : null
}

/**
 * Whether the assistant must stay silent for this conversation ON THIS SURFACE.
 *
 * THIS IS THE SWITCH ONLY, and the reply budget is deliberately NOT checked here. Reading the budget means
 * reading the workspace's messenger config, and this runs on every customer message - so folding it in would
 * put a settings read on the hot path for a case the switch already covers: spending the last answer SETS
 * `ai_disabled`. The one case the switch cannot express (an admin lowering the limit below what a thread
 * already spent, where no write happened) is caught where the limit is ALREADY being read for other reasons -
 * the Cassandra path's own budget gate, and the model path's `respond` check.
 *
 * A `workflow_step` is exempt, as before: a graph that explicitly asked for the assistant is the workspace's
 * own configured choice, and the existing convention is that such a graph is not overridden (see
 * conversation.service.ts). The budget governs the automatic replies, not a graph's explicit request.
 */
export async function isAssistantSilencedFor(
  conversationId: ConversationId,
  surface: 'widget' | 'workflow_step'
): Promise<boolean> {
  if (surface !== 'widget') return false
  // A missing row is NOT silenced: a deleted thread will not be answered anyway,
  // and reading it as silenced would silently stop the assistant for a hiccup.
  return (await isConversationAiDisabled(conversationId)) === true
}

/**
 * Whether the assistant may spend one of the thread's answers, logging when it may not.
 *
 * THE BUDGET GATE, kept here with the rest of "may the assistant answer here" rather than beside the spend:
 * the caller already reaches this module for the switch, and the orchestrator that calls it sits on a line
 * ceiling where a second import is a line it cannot spare.
 *
 * WHY IT READS THE LIMIT ITSELF, unlike {@link isAssistantSilencedFor}. That function runs on EVERY customer
 * message, so it must not add a settings read to the common path; this one is called after the caller has
 * already read the workspace config for other reasons, so the budget's limit is the only extra value needed.
 */
export async function maySpendAiReply(conversationId: ConversationId): Promise<boolean> {
  const { hasAiRepliesLeft } = await import('./conversation-ai.budget')
  if (await hasAiRepliesLeft(conversationId)) return true
  log.info({ conversationId }, 'assistant turn skipped: ai reply allowance spent')
  return false
}
