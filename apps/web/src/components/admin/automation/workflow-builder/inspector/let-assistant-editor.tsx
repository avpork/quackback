/**
 * The `let_assistant_answer` block editor. Runtime seam: action.executor.ts
 * invokes runAssistantTurnForConversation with `stepInstructions`.
 */
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Textarea } from '@/components/ui/textarea'
import { Field } from './shared'
import { MAX_ASSISTANT_STEP_INSTRUCTIONS, type TreeStep } from '../../workflow-graph'
import { usePermission } from '@/lib/client/hooks/use-permission'
import { PERMISSIONS } from '@/lib/shared/permissions'
import { settingsQueries } from '@/lib/client/queries/settings'
import { assistantWaitMinutes } from '@/lib/shared/workflows/abandoned-auto-close'
import { INLINE_LINK } from '@/components/admin/settings/inline-link'

export function LetAssistantAnswerEditor({
  step,
  onChange,
}: {
  step: Extract<TreeStep, { kind: 'let_assistant_answer' }>
  onChange: (step: TreeStep) => void
}) {
  const intl = useOptionalIntl()
  const canAgent = usePermission(PERMISSIONS.AI_CUSTOMER_MANAGE)
  const autoClose = useQuery(settingsQueries.workflowAbandonedAutoClose())
  const escalateMinutes = assistantWaitMinutes(autoClose.data)

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {' '}
        {intl.formatMessage({
          id: 'admin.automation.inspector.handsTheTurnToTheAiAgentUsingIts',
          defaultMessage: 'Hands the turn to the AI agent using its',
        })}{' '}
        {canAgent ? (
          <Link to="/admin/settings/agent" className={INLINE_LINK}>
            {' '}
            {intl.formatMessage({
              id: 'admin.automation.inspector.agentSettings',
              defaultMessage: 'Agent settings',
            })}{' '}
          </Link>
        ) : (
          intl.formatMessage({
            id: 'admin.automation.inspector.agentSettings',
            defaultMessage: 'Agent settings',
          })
        )}{' '}
        {intl.formatMessage({
          id: 'admin.automation.inspector.plusAnyOneTimeInstructionBelowForJustThisStepE',
          defaultMessage:
            ', plus any one-time instruction below for just this step. Escalates after',
        })}{' '}
        {intl.formatMessage(
          {
            id: 'admin.automation.inspector.escalatesAfterMinutes',
            defaultMessage:
              "{count, plural, one {# minute} other {# minutes}} if the agent can't reply.",
          },
          { count: escalateMinutes }
        )}
      </p>

      <Field
        label={intl.formatMessage({
          id: 'admin.automation.inspector.instructionsForThisStepOptional',
          defaultMessage: 'Instructions for this step (optional)',
        })}
      >
        <Textarea
          value={step.instructions ?? ''}
          onChange={(e) => onChange({ ...step, instructions: e.target.value || undefined })}
          maxLength={MAX_ASSISTANT_STEP_INSTRUCTIONS}
          placeholder={intl.formatMessage({
            id: 'admin.automation.inspector.eGFocusOnlyOnBillingQuestionsHandOffAnythingEl',
            defaultMessage: 'e.g. Focus only on billing questions; hand off anything else.',
          })}
          className="min-h-20 text-sm"
        />
        <p className="text-[11px] text-muted-foreground">
          {' '}
          {intl.formatMessage({
            id: 'admin.automation.inspector.addedToTheAgentsPromptForThisTurnOnlyItNeverCh',
            defaultMessage:
              "Added to the agent's prompt for this turn only. It never changes the workspace-wide configuration.",
          })}{' '}
        </p>
      </Field>

      <p className="text-xs text-muted-foreground">
        {' '}
        {intl.formatMessage({
          id: 'admin.automation.inspector.continuesOnItsDefaultPathOnceTheAgentAnswersIf',
          defaultMessage:
            'Continues on its default path once the agent answers. If the conversation escalates to a human, the run instead follows the “If escalated to a human” path below.',
        })}{' '}
      </p>
    </div>
  )
}
