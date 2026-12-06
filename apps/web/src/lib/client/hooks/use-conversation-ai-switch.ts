/**
 * Client-side glue for the per-conversation AI switch (the header button).
 *
 * A single mutation and nothing else. The current state is NOT fetched here: the agent-facing
 * `ConversationDTO` already carries `aiDisabled`, so the button renders from the conversation the thread
 * is displaying. That matters, because a second source of truth is how a switch ends up showing "on"
 * while the server has it off.
 *
 * Mirrors `useInboxTranslation`'s shape - the same useMutation + toast + onChanged idiom as the other
 * per-conversation teammate switch, so the two behave identically from the user's point of view.
 */
import { useCallback } from 'react'
import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import type { ConversationId } from '@quackback/ids'
import { setConversationAiDisabledFn } from '@/lib/server/functions/conversation'
import { useOptionalIntl } from '@/lib/client/use-optional-intl'

export interface UseConversationAiSwitchOptions {
  conversationId: ConversationId | undefined
  /** Re-reads the conversation so the button shows what the server stored. */
  onChanged?: () => void
}

export interface UseConversationAiSwitchResult {
  /** Sends the new state; the caller decides what the next state should be. */
  setAiDisabled: (aiDisabled: boolean) => void
  pending: boolean
}

export function useConversationAiSwitch({
  conversationId,
  onChanged,
}: UseConversationAiSwitchOptions): UseConversationAiSwitchResult {
  // `useOptionalIntl` rather than `useIntl`: `lib/client` wording a toast is exactly what that hook
  // exists for, and the thread that renders this switch uses it too. A plain `useIntl` would throw
  // wherever the thread renders outside a provider, which is the case `useOptionalIntl` was added for.
  const intl = useOptionalIntl()

  const mutation = useMutation({
    mutationFn: (aiDisabled: boolean) =>
      setConversationAiDisabledFn({ data: { conversationId: conversationId!, aiDisabled } }),
    onSuccess: () => onChanged?.(),
    onError: () =>
      toast.error(
        intl.formatMessage({
          id: 'admin.conversation.ai.updateFailed',
          defaultMessage: "Couldn't change the AI setting",
        })
      ),
  })

  const setAiDisabled = useCallback(
    (aiDisabled: boolean) => {
      if (!conversationId) return
      mutation.mutate(aiDisabled)
    },
    [conversationId, mutation]
  )

  return { setAiDisabled, pending: mutation.isPending }
}
