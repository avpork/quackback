/**
 * The per-conversation AI switch: a teammate can silence the assistant for one thread.
 *
 * WHY THIS EXISTS. The assistant is ON by default because it is the point of the feature: a trader's
 * question in support is answered from their own server. But a specialist needs to be able to take a
 * thread offline from the assistant's point of view - while investigating by hand, or when the customer's
 * question must not leave the workspace. That decision is PER CONVERSATION, so silencing one thread
 * never affects another.
 *
 * WHAT "OFF" MEANS, precisely. It stops the turn at the earliest gate
 * (`shouldConsiderAssistant` in conversation.service.ts), before any work is done, so the customer's
 * message stays entirely inside Quackback: nothing is sent to ai.iieasy.ru, no token is refreshed, no
 * model is consulted. The customer sees no difference - their message is still delivered to the team,
 * which then answers by hand.
 *
 * MIRRORS `setInboxTranslationEnabled` deliberately: the same shape as the other per-conversation
 * teammate switch (validate the actor, assert visibility, write the column, return the agent DTO), so the
 * two read the same way and a future contributor finds no surprise.
 */
import { db, conversations, eq } from '@/lib/server/db'
import type { ConversationId } from '@quackback/ids'
import type { Actor } from '@/lib/server/policy/types'
import { canActAsAgent } from '@/lib/server/policy/conversation'
import { ForbiddenError } from '@/lib/shared/errors'
import { publishConversationUpdate } from '@/lib/server/realtime/conversation-channels'
import { assertConversationVisible } from './conversation-visibility'
import { conversationToDTO } from './conversation.query'
import type { ConversationDTO } from '@/lib/shared/conversation/types'

/**
 * Turn the AI answerer on or off for one conversation.
 *
 * The actor gate is `canActAsAgent`, the same one the reply composer uses, so anyone who can answer a
 * customer can also decide whether the assistant may. That is intentional: making this a
 * settings-level permission would leave the specialist who notices a bad AI answer unable to stop it.
 *
 * TURNING IT ON RENEWS THE ALLOWANCE. The assistant stops by itself once it has spent the workspace's
 * answers for the thread (see conversation-ai.budget.ts), which sets this same flag. So the button that
 * turns it back on is also the one that grants another round - the owner's rule, "turn it on again, but
 * again for three questions". The counter resets in the same write as the flag, so a teammate can never
 * enable a thread and find it already exhausted.
 */
export async function setConversationAiDisabled(
  conversationId: ConversationId,
  aiDisabled: boolean,
  actor: Actor
): Promise<ConversationDTO> {
  const decision = canActAsAgent(actor)
  if (!decision.allowed) throw new ForbiddenError('FORBIDDEN', decision.reason)

  // Throws NotFound/Forbidden for a conversation the actor cannot see, so the write cannot become a
  // way to probe for ids.
  await assertConversationVisible(conversationId, actor)

  const [updated] = await db
    .update(conversations)
    .set({
      aiDisabled,
      // Enabling grants a fresh allowance; disabling leaves the spent count
      // alone, so turning it off and on again is what refills it - and a thread
      // someone merely paused keeps the answers it had already used.
      ...(aiDisabled ? {} : { aiRepliesUsed: 0 }),
      updatedAt: new Date(),
    })
    .where(eq(conversations.id, conversationId))
    .returning()

  const dto = await conversationToDTO(updated, 'agent')
  // Publishes to every open inbox, so a teammate watching the same thread sees the switch move rather
  // than a stale button that lies about whether the assistant is answering.
  await publishConversationUpdate(conversationId, dto)
  return dto
}
