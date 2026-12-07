/**
 * The per-conversation AI switch in the thread header.
 *
 * WHAT IT DOES. One button that turns the AI answerer on or off for THIS conversation. When off, the
 * customer's messages stay inside Quackback and are never sent to the trader's own AI server - the gate
 * is `shouldConsiderAssistant`, so nothing is even attempted.
 *
 * WHY THE COLOUR CARRIES THE MEANING. A plain outline button in a row of icon buttons would read as
 * "another action"; this is a STATE, and a specialist glancing at a thread needs to know at once whether
 * an assistant is answering. So the button is filled with a gradient and its label is the ACTION:
 *
 *   AI on  -> a cool blue-cyan gradient, label "Выключить AI" (the thing you can do)
 *   AI off -> a warm red gradient with a hint of blue, label "Включить AI"
 *
 * The gradients are soft two-stop washes rather than flat fills, and the inner highlight (`ring-1
 * ring-inset ring-white/20`) plus the shadow give it the slight lift of a physical switch - so it looks
 * deliberate beside the flat icon buttons instead of like a mis-styled one.
 *
 * The colour is never the ONLY signal: the label says what will happen, `aria-pressed` reports the state
 * to a screen reader, and the title spells it out. A colour-blind specialist loses nothing.
 */
import { SparklesIcon } from '@heroicons/react/24/outline'
import { cn } from '@/lib/shared/utils'
import type { ConversationId } from '@quackback/ids'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { useConversationAiSwitch } from '@/lib/client/hooks/use-conversation-ai-switch'

export interface ConversationAiSwitchProps {
  conversationId: ConversationId
  /** True when the assistant is silenced for this conversation. */
  aiDisabled: boolean
  /** Answers the AI may still give here; null when the caller has no count. */
  aiRepliesRemaining?: number | null
  onChanged?: () => void
  className?: string
}

export function ConversationAiSwitch({
  conversationId,
  aiDisabled,
  aiRepliesRemaining,
  onChanged,
  className,
}: ConversationAiSwitchProps) {
  // The thread uses `useOptionalIntl` and renders in places without an IntlProvider (its own tests
  // among them), so this must too - a plain `useIntl` would throw the moment the header mounted.
  const intl = useOptionalIntl()
  const { setAiDisabled, pending } = useConversationAiSwitch({ conversationId, onChanged })

  // WHAT THE BUTTON MEANS, in one value. The assistant answers only while it is
  // switched on AND has answers left in this thread. Both ways of being silent
  // collapse into one state, because the teammate's action is the same for both:
  // grant another round. That is what makes the switch flip by itself when the
  // budget runs out, with no separate "exhausted" control to learn.
  const exhausted = aiRepliesRemaining === 0
  const canAnswer = !aiDisabled && !exhausted

  // `defaultMessage` is the ENGLISH the catalog holds for this id, verbatim - it is the fallback for a
  // locale whose catalog has not loaded, and `default-messages.test.ts` compares it against en.json
  // character for character. The Russian a user sees comes from ru.json, never from here.
  const label = canAnswer
    ? intl.formatMessage({ id: 'admin.conversation.ai.disable', defaultMessage: 'Turn off AI' })
    : intl.formatMessage({ id: 'admin.conversation.ai.enable', defaultMessage: 'Turn on AI' })

  // The title says WHICH way it is silent, so a specialist can tell "someone turned
  // it off" from "it answered everything it was allowed and stopped by itself".
  const title = canAnswer
    ? intl.formatMessage({
        id: 'admin.conversation.ai.onHint',
        defaultMessage: 'AI answers here. Turn it off to keep messages in Quackback.',
      })
    : aiDisabled
      ? intl.formatMessage({
          id: 'admin.conversation.ai.offHint',
          defaultMessage: 'AI is off here. Messages stay in Quackback.',
        })
      : intl.formatMessage({
          id: 'admin.conversation.ai.exhaustedHint',
          defaultMessage:
            'The AI used its answers for this conversation. Turn it on to give it another round.',
        })

  return (
    <button
      type="button"
      // Turning it ON is what renews the allowance (see conversation-ai.service.ts),
      // so both silent states take the same action; only "on and able" turns it off.
      onClick={() => setAiDisabled(canAnswer)}
      disabled={pending}
      aria-pressed={canAnswer}
      title={title}
      data-ai-replies-remaining={aiRepliesRemaining ?? undefined}
      className={cn(
        // A pill, not a square: the label needs room, and the shape reads as a state toggle rather than
        // one more icon action beside it.
        'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold',
        'shadow-sm ring-1 ring-inset transition-all duration-200',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
        'disabled:cursor-not-allowed disabled:opacity-60',
        canAnswer
          ? // ON: a cool cyan-to-blue wash, the calm "working" state.
            cn(
              'bg-gradient-to-r from-cyan-500 via-sky-500 to-blue-600',
              'text-white ring-white/20',
              'hover:from-cyan-400 hover:via-sky-400 hover:to-blue-500'
            )
          : // OFF: a warm red wash cooling into indigo at the far end, so it is unmistakably "not
            // answering" without looking like a destructive action next to Close. A budget that ran out
            // wears the same wash, because the state a specialist needs to notice is the same.
            cn(
              'bg-gradient-to-r from-rose-500 via-red-500 to-indigo-500',
              'text-white ring-white/20',
              'hover:from-rose-400 hover:via-red-400 hover:to-indigo-400'
            ),
        className
      )}
    >
      <SparklesIcon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{label}</span>
    </button>
  )
}
