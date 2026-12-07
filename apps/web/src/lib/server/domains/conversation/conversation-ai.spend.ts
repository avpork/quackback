/**
 * Spend an AI reply, and hand the thread to the team when that was the last one.
 *
 * WHY THIS IS NOT INSIDE `conversation-ai.budget.ts`. Spending the counter is one
 * database statement; handing off is a different owner's work - it writes the
 * conversation's status and assignee, emits the customer-visible "Connecting you
 * to the team" marker, classifies attributes, and dispatches the
 * `assistant.handed_off` event. Putting that in the budget module would drag the
 * conversation service's whole graph (routing, workflows, attributes) into a
 * module the assistant path reads on every message.
 *
 * WHY THE HANDOFF REUSES THE ASSISTANT'S OWN PRIMITIVE. `executeAssistantHandoff`
 * is what every other Quinn escalation already goes through, so the customer sees
 * the same transition, routing places the thread the same way, and a workspace
 * with an `assistant.handed_off` workflow keeps working. A bespoke "budget ran
 * out" path would be a second hand-off implementation to keep in step.
 */
import type { ConversationId } from '@quackback/ids'
import { logger } from '@/lib/server/logger'
import { spendAiReply } from './conversation-ai.budget'

const log = logger.child({ component: 'conversation-ai-spend' })

/**
 * Record one delivered answer; when the allowance is now spent, hand the thread
 * to the team - unless this turn already handed it off.
 *
 * WHY `skipHandoff` EXISTS. A model turn can decide to hand off in the same turn
 * that spends the last answer, and its own handoff already emits the
 * customer-visible "Connecting you to the team" marker. Running this one as well
 * would post that marker twice for one conversation. The counter and the switch
 * are still spent in that case; only the second hand-off is skipped.
 *
 * BEST EFFORT, deliberately. This runs after the customer's answer was posted, so
 * a failure here must not turn a successful answer into an error the caller
 * reports. The budget itself is one statement and is expected to succeed; the
 * hand-off is the part that can fail on other domains' terms, and a failure there
 * leaves the thread with its team as usual - the assistant is silenced by the
 * same statement that spent the budget, so it cannot answer again regardless.
 */
export async function spendAiReplyAndMaybeHandOff(
  conversationId: ConversationId,
  opts?: { skipHandoff?: boolean }
): Promise<{ used: number; limit: number; exhausted: boolean }> {
  const spend = await spendAiReply(conversationId)
  if (!spend.exhausted || opts?.skipHandoff) return spend

  log.info(
    { conversationId, used: spend.used, limit: spend.limit },
    'ai reply allowance spent; handing the conversation to the team'
  )
  try {
    const { executeAssistantHandoff } = await import('./conversation.service')
    const { ensureAssistantPrincipal } =
      await import('@/lib/server/domains/assistant/assistant.principal')
    const author = await ensureAssistantPrincipal()
    await executeAssistantHandoff(conversationId, 'reply_budget_exhausted', {
      principalId: author.id,
      displayName: author.displayName ?? undefined,
      avatarUrl: author.avatarUrl ?? undefined,
    })
  } catch (err) {
    // The budget is already spent and the switch is already on, so the assistant
    // is stopped either way; only the customer-visible hand-off marker is missing.
    log.error({ err, conversationId }, 'handoff after ai reply allowance failed')
  }
  return spend
}
