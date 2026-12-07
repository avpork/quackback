/**
 * Reading the per-conversation AI state: the teammate's switch, and the reply budget.
 *
 * WHY THIS IS ITS OWN MODULE, separate from `conversation-ai.service.ts` (the write path). The reader is
 * called from the assistant orchestrator, which runs on every widget message; the writer is called only
 * when a teammate presses the header button. Keeping them apart lets the orchestrator import a module
 * whose only dependency is the database, instead of dragging the service's graph (DTO building,
 * visibility checks, realtime publishing) onto the hot path.
 *
 * WHY THE TWO ARE READ TOGETHER. They answer one question - may the assistant answer here - and they live
 * on the SAME ROW. Reading the switch and the counter in two queries would double this path's database work
 * for every customer message to learn one row's contents; the two are selected once, below.
 */
import { db, conversations, eq } from '@/lib/server/db'
import type { ConversationId } from '@quackback/ids'
import { normalizeAiReplyLimit, aiRepliesExhausted } from '@/lib/shared/assistant/reply-budget'

/** The one row read this module needs: the switch and the answers already delivered. */
async function readAiState(
  conversationId: ConversationId
): Promise<{ aiDisabled: boolean; aiRepliesUsed: number } | null> {
  const [row] = await db
    .select({
      aiDisabled: conversations.aiDisabled,
      aiRepliesUsed: conversations.aiRepliesUsed,
    })
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .limit(1)
  return row ? { aiDisabled: row.aiDisabled === true, aiRepliesUsed: row.aiRepliesUsed } : null
}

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
  const state = await readAiState(conversationId)
  return state ? state.aiDisabled : null
}

/**
 * Whether the assistant must stay silent for this conversation ON THIS SURFACE.
 *
 * The surface rule lives here, beside the reader, so the orchestrator that asks stays three lines and the
 * two cannot drift apart. A `workflow_step` is deliberately exempt: a graph that explicitly asked for the
 * assistant is the workspace's own configured choice, and the existing convention is that such a graph is
 * not overridden (see conversation.service.ts). For the same reason an exhausted reply budget does not
 * block a workflow step - the graph asks for an answer, and the budget governs the automatic replies.
 *
 * TWO WAYS TO BE SILENT, and both are checked because neither implies the other:
 *
 *   - the teammate's switch, which is what the header button writes;
 *   - a spent reply budget, which SETS that switch but can also be spent with the switch still off - an
 *     admin who lowered the limit below what a thread already used, where no write happened.
 */
export async function isAssistantSilencedFor(
  conversationId: ConversationId,
  surface: 'widget' | 'workflow_step'
): Promise<boolean> {
  if (surface !== 'workflow_step') {
    const state = await readAiState(conversationId)
    // A missing row is NOT silenced: a deleted thread will not be answered anyway, and
    // reading it as silenced would silently stop the assistant for a database hiccup.
    if (!state) return false
    if (state.aiDisabled) return true
    const { getMessengerConfig } = await import('@/lib/server/domains/settings/settings.widget')
    const limit = normalizeAiReplyLimit((await getMessengerConfig()).assistant?.replyLimit)
    if (aiRepliesExhausted({ used: state.aiRepliesUsed, limit })) return true
  }
  return false
}
