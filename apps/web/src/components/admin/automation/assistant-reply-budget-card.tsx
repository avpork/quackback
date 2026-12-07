/**
 * The per-conversation answer budget, edited under AI & Automation → Basics.
 *
 * WHY IT IS ITS OWN CARD. It sits beside the identity ("who the agent is") and the response style ("how it
 * writes") because it answers the third question an admin has: "how much will it do?". Unlike those two it
 * is not about voice at all - it is the rule that the agent answers a set number of questions in a thread
 * and then steps aside for the team - so it reads as its own setting rather than a field of "Response style".
 *
 * WHY A NUMBER RATHER THAN THE PAUSE BUTTON. Pausing is all-or-nothing and workspace-wide; this bounds a
 * single thread. A workspace may well want the agent on for everyone, answering a few questions per thread
 * before a person takes over - which is the owner's rule and the usual shape for support.
 *
 * IT SAVES THROUGH THE SAME MUTATION THE PAUSE CONTROL USES, because it lives in the same stored object
 * (`messenger.assistant`). A second writer for one object is how the two ends up disagreeing about what is
 * saved, so the page owns the deployment state and this card only edits its own number within it.
 */
import { useEffect, useState } from 'react'

import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { SettingsCard } from '@/components/admin/settings/settings-card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { useUpdateWidgetAssistantDeployment } from '@/lib/client/mutations/assistant'
import { MAX_AI_REPLY_LIMIT, normalizeAiReplyLimit } from '@/lib/shared/assistant/reply-budget'
import type { WidgetAssistantDeployment } from './assistant-deployment-card'

export function AssistantReplyBudgetCard({
  deployment,
  onChange,
}: {
  deployment: WidgetAssistantDeployment
  /** Mirrors the saved value back to the page, which owns the deployment state. */
  onChange: (next: WidgetAssistantDeployment) => void
}) {
  const intl = useOptionalIntl()
  const updateDeployment = useUpdateWidgetAssistantDeployment()
  const stored = normalizeAiReplyLimit(deployment.replyLimit)
  // A string, so a half-typed value ("1" on the way to "12") is not renormalized
  // under the cursor; the number is derived when it is saved.
  const [draft, setDraft] = useState<string>(String(stored))

  useEffect(() => {
    if (updateDeployment.isPending) return
    setDraft(String(stored))
  }, [stored, updateDeployment.isPending])

  async function save() {
    const next = normalizeAiReplyLimit(draft)
    setDraft(String(next))
    if (next === stored) return
    try {
      await updateDeployment.mutateAsync({ ...deployment, replyLimit: next })
      onChange({ ...deployment, replyLimit: next })
    } catch {
      // The mutation surfaces the failure itself; put the field back so it never
      // shows a number the server did not accept.
      setDraft(String(stored))
    }
  }

  return (
    <SettingsCard
      title={intl.formatMessage({
        id: 'automation.agent.replyBudget.title',
        defaultMessage: 'Answers per conversation',
      })}
      description={intl.formatMessage({
        id: 'automation.agent.replyBudget.description',
        defaultMessage:
          'How many questions the AI agent answers in one conversation before the team takes over.',
      })}
    >
      <div className="flex items-end gap-3">
        <div className="space-y-1.5">
          <label htmlFor="assistant-reply-limit" className="text-sm font-medium">
            {intl.formatMessage({
              id: 'automation.agent.replyBudget.limitLabel',
              defaultMessage: 'Answers',
            })}
          </label>
          <Input
            id="assistant-reply-limit"
            type="number"
            min={0}
            max={MAX_AI_REPLY_LIMIT}
            step={1}
            value={draft}
            inputMode="numeric"
            className="w-24"
            disabled={updateDeployment.isPending}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => void save()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void save()
            }}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={updateDeployment.isPending || normalizeAiReplyLimit(draft) === stored}
          onClick={() => void save()}
        >
          {intl.formatMessage({ id: 'automation.agent.replyBudget.save', defaultMessage: 'Save' })}
        </Button>
      </div>
      {normalizeAiReplyLimit(draft) === 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          {intl.formatMessage({
            id: 'automation.agent.replyBudget.zeroHint',
            defaultMessage:
              'With 0 the agent never answers on its own. Pause the Agent to stop it everywhere.',
          })}
        </p>
      )}
      {Number(draft) > MAX_AI_REPLY_LIMIT && (
        <p className="mt-3 text-xs text-destructive">
          {intl.formatMessage(
            {
              id: 'automation.agent.replyBudget.tooHigh',
              defaultMessage: 'The most you can set is {max}.',
            },
            { max: MAX_AI_REPLY_LIMIT }
          )}
        </p>
      )}
    </SettingsCard>
  )
}
