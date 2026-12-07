/**
 * Reading the per-conversation AI switch.
 *
 * WHY THIS IS ITS OWN MODULE, separate from `conversation-ai.service.ts` (the write path). The reader is
 * called from the assistant orchestrator, which runs on every widget message; the writer is called only
 * when a teammate presses the header button. Keeping them apart lets the orchestrator import a module
 * whose only dependency is the database, instead of dragging the service's graph (DTO building,
 * visibility checks, realtime publishing) onto the hot path.
 */
import { db, conversations, eq } from '@/lib/server/db'
import type { ConversationId } from '@quackback/ids'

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
 * The surface rule lives here, beside the reader, so the orchestrator that asks stays three lines and the
 * two cannot drift apart. A `workflow_step` is deliberately exempt: a graph that explicitly asked for the
 * assistant is the workspace's own configured choice, and the existing convention is that such a graph is
 * not overridden (see conversation.service.ts). For the same reason an exhausted reply budget does not
 * block a workflow step - the graph asks for an answer, and the budget governs the automatic replies.
 */
export async function isAssistantSilencedFor(
  conversationId: ConversationId,
  surface: 'widget' | 'workflow_step'
): Promise<boolean> {
  if (surface !== 'widget') return false
  if ((await isConversationAiDisabled(conversationId)) === true) return true
  // The reply budget as well as the stored switch. Exhaustion SETS the switch, so
  // the common case is already caught above; this also covers the case the switch
  // cannot express - an admin LOWERING the limit below what a thread has already
  // spent, where no write happened and the thread is over budget with the switch
  // still off. Read lazily so the switch, which is in the row already asked for,
  // decides first.
  const { hasAiRepliesLeft } = await import('./conversation-ai.budget')
  if (await hasAiRepliesLeft(conversationId)) return false
  return true
}
