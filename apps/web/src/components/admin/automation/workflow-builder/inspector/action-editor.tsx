/**
 * The action step editor, ported from the old popover version: each action
 * type's config UI (team/agent selects, tag picker, priority, snooze, SLA
 * policy, set attribute). Logic and config shapes are unchanged — only the
 * home (inspector panel instead of a popover) and the entity source (the
 * shared WorkflowEntitiesProvider instead of a canvas-local context) differ.
 */
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { CopyButton } from '@/components/shared/copy-button'
import { getWorkflowWebhookSecretFn } from '@/lib/server/functions/workflows'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { DateTimePicker } from '@/components/ui/datetime-picker'
import { AttributeValueInput } from '@/components/admin/conversation/attribute-value-input'
import { MAX_CONVERSATION_MESSAGE_LENGTH } from '@/lib/shared/conversation/types'
import { useWorkflowEntities } from '../entities'
import { Field, EntitySelect, DurationInput } from './shared'
import {
  ACTION_LABEL_IDS,
  ACTION_LABELS,
  ACTION_TYPES,
  PRIORITIES,
  PRIORITY_LABELS,
  attributeValueText,
  defaultAction,
  isNeedsSetupRef,
  parseAttributeValue,
  type ActionType,
  type GraphAction,
} from '../../workflow-graph'

type SnoozeAction = Extract<GraphAction, { type: 'snooze' }>
type SnoozeMode = 'reply' | 'duration' | 'datetime'

/** Default duration (1 hour) when switching into relative mode — matches the
 *  wait step's own default (createStep's 'wait' case, workflow-graph.ts). */
const DEFAULT_SNOOZE_SECONDS = 3600

/** Sentinel for convert_to_ticket's unset type: the customer-category default
 *  (Radix Select items can't carry an empty value, so "clear" is an item). */
const CATEGORY_DEFAULT_TYPE = '__category_default__'

function snoozeMode(action: SnoozeAction): SnoozeMode {
  if ('seconds' in action) return 'duration'
  return action.untilIso === null ? 'reply' : 'datetime'
}

export function ActionEditor({
  action,
  onChange,
}: {
  action: GraphAction
  onChange: (action: GraphAction) => void
}) {
  const intl = useOptionalIntl()
  const { members, teams, tags, slaPolicies, ticketStatuses, ticketTypes, attributes } =
    useWorkflowEntities()

  const setSnoozeMode = (mode: SnoozeMode) => {
    if (mode === 'reply') return onChange({ type: 'snooze', untilIso: null })
    if (mode === 'duration') return onChange({ type: 'snooze', seconds: DEFAULT_SNOOZE_SECONDS })
    const d = new Date()
    d.setDate(d.getDate() + 1)
    d.setHours(9, 0, 0, 0)
    onChange({ type: 'snooze', untilIso: d.toISOString() })
  }

  return (
    <div className="space-y-3">
      <Field
        label={intl.formatMessage({
          id: 'admin.automation.inspector.action',
          defaultMessage: 'Action',
        })}
      >
        <Select
          value={action.type}
          onValueChange={(v) => v !== action.type && onChange(defaultAction(v as ActionType))}
        >
          <SelectTrigger size="sm" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ACTION_TYPES.map((t) => (
              <SelectItem key={t} value={t}>
                {intl.formatMessage({ id: ACTION_LABEL_IDS[t], defaultMessage: ACTION_LABELS[t] })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      {action.type === 'assign_agent' && (
        <Field
          label={intl.formatMessage({ id: 'apiKeys.column.teammate', defaultMessage: 'Teammate' })}
        >
          <EntitySelect
            value={action.principalId}
            placeholder={intl.formatMessage({
              id: 'admin.automation.inspector.chooseTeammate',
              defaultMessage: 'Choose teammate',
            })}
            items={members}
            onChange={(principalId) => onChange({ ...action, principalId })}
          />
        </Field>
      )}

      {action.type === 'assign_team' && (
        <Field
          label={intl.formatMessage({
            id: 'widget.postDetail.teamAuthorFallback',
            defaultMessage: 'Team',
          })}
        >
          <EntitySelect
            value={action.teamId}
            placeholder={intl.formatMessage({
              id: 'admin.automation.inspector.chooseTeam',
              defaultMessage: 'Choose team',
            })}
            items={teams}
            onChange={(teamId) => onChange({ ...action, teamId })}
          />
        </Field>
      )}

      {(action.type === 'add_tag' || action.type === 'remove_tag') && (
        <Field
          label={intl.formatMessage({
            id: 'portal.roadmap.filter.category.tag',
            defaultMessage: 'Tag',
          })}
        >
          <EntitySelect
            value={action.tagId}
            placeholder={intl.formatMessage({
              id: 'admin.automation.inspector.chooseTag',
              defaultMessage: 'Choose tag',
            })}
            items={tags}
            onChange={(tagId) => onChange({ ...action, tagId })}
          />
        </Field>
      )}

      {action.type === 'set_priority' && (
        <Field
          label={intl.formatMessage({
            id: 'automation.agent.guidance.priorityLabel',
            defaultMessage: 'Priority',
          })}
        >
          <Select
            value={action.priority}
            onValueChange={(priority) =>
              onChange({ ...action, priority: priority as typeof action.priority })
            }
          >
            <SelectTrigger size="sm" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRIORITIES.map((p) => (
                <SelectItem key={p} value={p}>
                  {PRIORITY_LABELS[p]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}

      {action.type === 'snooze' && (
        <>
          <Field
            label={intl.formatMessage({
              id: 'admin.automation.inspector.snooze',
              defaultMessage: 'Snooze',
            })}
          >
            <Select
              value={snoozeMode(action)}
              onValueChange={(v) => setSnoozeMode(v as SnoozeMode)}
            >
              <SelectTrigger size="sm" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="reply">
                  {intl.formatMessage({
                    id: 'admin.automation.inspector.untilTheyReply',
                    defaultMessage: 'Until they reply',
                  })}
                </SelectItem>
                <SelectItem value="duration">
                  {intl.formatMessage({
                    id: 'admin.automation.inspector.forADuration',
                    defaultMessage: 'For a duration',
                  })}
                </SelectItem>
                <SelectItem value="datetime">
                  {intl.formatMessage({
                    id: 'admin.automation.inspector.untilADateTime',
                    defaultMessage: 'Until a date & time',
                  })}
                </SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {'seconds' in action && (
            <Field
              label={intl.formatMessage({
                id: 'admin.automation.inspector.duration',
                defaultMessage: 'Duration',
              })}
            >
              <DurationInput
                seconds={action.seconds}
                onChange={(seconds) => onChange({ type: 'snooze', seconds })}
              />
            </Field>
          )}
          {!('seconds' in action) && action.untilIso !== null && (
            <DateTimePicker
              value={new Date(action.untilIso)}
              minDate={new Date()}
              onChange={(d) => d && onChange({ type: 'snooze', untilIso: d.toISOString() })}
            />
          )}
        </>
      )}

      {action.type === 'apply_sla' && (
        <>
          <Field
            label={intl.formatMessage({
              id: 'admin.automation.inspector.applyTo',
              defaultMessage: 'Apply to',
            })}
          >
            {/* Ticket-anchored TTR (support platform §4.6): 'ticket' stamps
                the policy's time-to-resolve clock onto the conversation's
                linked customer ticket instead of the conversation clocks.
                Absent target = 'conversation' (pre-target graphs). */}
            <Select
              value={action.target ?? 'conversation'}
              onValueChange={(target) =>
                onChange({ ...action, target: target as 'conversation' | 'ticket' })
              }
            >
              <SelectTrigger size="sm" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="conversation">
                  {intl.formatMessage({
                    id: 'portal.support.untitled',
                    defaultMessage: 'Conversation',
                  })}
                </SelectItem>
                <SelectItem value="ticket">
                  {intl.formatMessage({
                    id: 'admin.automation.inspector.linkedTicketTimeToResolve',
                    defaultMessage: 'Linked ticket (time to resolve)',
                  })}
                </SelectItem>
              </SelectContent>
            </Select>
            {(action.target ?? 'conversation') === 'ticket' && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                {' '}
                {intl.formatMessage({
                  id: 'admin.automation.inspector.appliesToTheConversationsLinkedCustomerTicketN',
                  defaultMessage:
                    "Applies to the conversation's linked customer ticket. No linked ticket, or a policy with no time-to-resolve target, does nothing.",
                })}{' '}
              </p>
            )}
          </Field>
          <Field
            label={intl.formatMessage({
              id: 'admin.automation.inspector.slaPolicy',
              defaultMessage: 'SLA policy',
            })}
          >
            {/* Template needs-setup placeholders read as unset (show the
              placeholder text), unlike a real-but-unresolved stored id. */}
            <Select
              value={isNeedsSetupRef(action.policyId) ? undefined : action.policyId || undefined}
              onValueChange={(policyId) => onChange({ ...action, policyId })}
            >
              <SelectTrigger size="sm" className="w-full">
                <SelectValue
                  placeholder={intl.formatMessage({
                    id: 'admin.automation.inspector.chooseSlaPolicy',
                    defaultMessage: 'Choose SLA policy',
                  })}
                />
              </SelectTrigger>
              <SelectContent>
                {slaPolicies.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    <span className="flex flex-col items-start">
                      <span>
                        {p.name}
                        {/* Target=ticket only reads the resolve clock — say so on
                            policies that don't set one (they no-op there). */}
                        {(action.target ?? 'conversation') === 'ticket' &&
                          !p.hasTimeToResolveTarget && (
                            <span className="text-muted-foreground">
                              {' '}
                              {intl.formatMessage({
                                id: 'admin.automation.inspector.noResolveTarget',
                                defaultMessage: '(no resolve target)',
                              })}
                            </span>
                          )}
                      </span>
                      <span className="text-xs text-muted-foreground">{p.targetsSummary}</span>
                    </span>
                  </SelectItem>
                ))}
                {/* A stored id that no longer resolves (archived / imported JSON)
                  stays selectable so the step doesn't render blank. */}
                {action.policyId &&
                  !isNeedsSetupRef(action.policyId) &&
                  !slaPolicies.some((p) => p.id === action.policyId) && (
                    <SelectItem value={action.policyId}>
                      <span className="font-mono text-xs">{action.policyId}</span>
                    </SelectItem>
                  )}
              </SelectContent>
            </Select>
          </Field>
        </>
      )}

      {action.type === 'set_attribute' && (
        <>
          <Field
            label={intl.formatMessage({
              id: 'admin.automation.inspector.attribute',
              defaultMessage: 'Attribute',
            })}
          >
            <EntitySelect
              value={action.key}
              placeholder={intl.formatMessage({
                id: 'admin.automation.inspector.chooseAttribute',
                defaultMessage: 'Choose attribute',
              })}
              items={attributes.map((d) => ({ id: d.key, name: d.label }))}
              // Reset the value on a definition switch: types differ.
              onChange={(key) => onChange({ ...action, key, value: null })}
            />
          </Field>
          {(() => {
            const def = attributes.find((d) => d.key === action.key)
            if (def) {
              return (
                <Field
                  label={intl.formatMessage({
                    id: 'ui.dnsRecord.columnValue',
                    defaultMessage: 'Value',
                  })}
                >
                  <AttributeValueInput
                    definition={def}
                    value={action.value}
                    onChange={(value) => onChange({ ...action, value })}
                    className="w-full"
                  />
                </Field>
              )
            }
            // A stored graph can reference a key with no live definition
            // (archived, or authored before the registry): keep the raw
            // JSON-typed input so the node stays editable.
            if (action.key) {
              return (
                <Field
                  label={intl.formatMessage({
                    id: 'ui.dnsRecord.columnValue',
                    defaultMessage: 'Value',
                  })}
                >
                  <Input
                    value={attributeValueText(action.value)}
                    onChange={(e) =>
                      onChange({ ...action, value: parseAttributeValue(e.target.value) })
                    }
                    placeholder="vip"
                    className="h-8 text-sm"
                  />
                </Field>
              )
            }
            return null
          })()}
        </>
      )}

      {action.type === 'add_note' && (
        <Field
          label={intl.formatMessage({
            id: 'admin.automation.inspector.note',
            defaultMessage: 'Note',
          })}
        >
          <Textarea
            value={action.body}
            onChange={(e) => onChange({ ...action, body: e.target.value })}
            maxLength={MAX_CONVERSATION_MESSAGE_LENGTH}
            placeholder={intl.formatMessage({
              id: 'admin.automation.inspector.eGEscalatedPerTheCustomersVipTierRoutingToTheB',
              defaultMessage:
                "e.g. Escalated per the customer's VIP tier, routing to the billing team.",
            })}
            className="min-h-20 text-sm"
          />
          <p className="text-[11px] text-muted-foreground">
            {' '}
            {intl.formatMessage({
              id: 'admin.automation.inspector.postedAsAnInternalNoteVisibleToTeammatesOnlyNe',
              defaultMessage:
                'Posted as an internal note, visible to teammates only, never to the customer. Plain text for now.',
            })}{' '}
          </p>
        </Field>
      )}

      {action.type === 'close' && (
        <p className="text-xs text-muted-foreground">
          {' '}
          {intl.formatMessage({
            id: 'admin.automation.inspector.closesTheConversationAndEndsTheRunForThisPath',
            defaultMessage: 'Closes the conversation and ends the run for this path.',
          })}{' '}
        </p>
      )}

      {action.type === 'reopen' && (
        <p className="text-xs text-muted-foreground">
          {' '}
          {intl.formatMessage({
            id: 'admin.automation.inspector.reopensAClosedConversationMovingItBackIntoAnAc',
            defaultMessage: 'Reopens a closed conversation, moving it back into an active queue.',
          })}{' '}
        </p>
      )}

      {action.type === 'set_ticket_status' && (
        <Field
          label={intl.formatMessage({
            id: 'admin.automation.inspector.ticketStatus',
            defaultMessage: 'Ticket status',
          })}
        >
          <EntitySelect
            value={action.statusId}
            placeholder={intl.formatMessage({
              id: 'admin.automation.inspector.chooseTicketStatus',
              defaultMessage: 'Choose ticket status',
            })}
            items={ticketStatuses}
            onChange={(statusId) => onChange({ ...action, statusId })}
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            {' '}
            {intl.formatMessage({
              id: 'admin.automation.inspector.appliesToTheConversationsLinkedCustomerTicketN2',
              defaultMessage:
                "Applies to the conversation's linked customer ticket. No linked ticket fails this step.",
            })}{' '}
          </p>
        </Field>
      )}

      {action.type === 'convert_to_ticket' && (
        <Field
          label={intl.formatMessage({
            id: 'admin.automation.inspector.ticketType',
            defaultMessage: 'Ticket type',
          })}
        >
          <EntitySelect
            value={action.ticketTypeId ?? CATEGORY_DEFAULT_TYPE}
            placeholder={intl.formatMessage({
              id: 'admin.automation.inspector.categoryDefault',
              defaultMessage: 'Category default',
            })}
            items={[{ id: CATEGORY_DEFAULT_TYPE, name: 'Category default' }, ...ticketTypes]}
            onChange={(ticketTypeId) =>
              onChange({
                ...action,
                ticketTypeId: ticketTypeId === CATEGORY_DEFAULT_TYPE ? undefined : ticketTypeId,
              })
            }
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            {' '}
            {intl.formatMessage({
              id: 'admin.automation.inspector.createsACustomerTicketFromThisConversationAndL',
              defaultMessage:
                'Creates a customer ticket from this conversation and links it. Already linked to a ticket? Does nothing. "Category default" files the customer-category default type.',
            })}{' '}
          </p>
        </Field>
      )}

      {action.type === 'send_webhook' && (
        <Field
          label={intl.formatMessage({
            id: 'admin.settings.integrations.statusSync.webhookUrl',
            defaultMessage: 'Webhook URL',
          })}
        >
          <Input
            type="url"
            inputMode="url"
            value={action.url}
            onChange={(e) => onChange({ ...action, url: e.target.value })}
            placeholder="https://example.com/hooks/quackback"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            {' '}
            {intl.formatMessage({
              id: 'admin.automation.inspector.sendsAnIdempotentPostWithTheWorkflowRunAndConv',
              defaultMessage:
                'Sends an idempotent POST with the workflow run and conversation context.',
            })}{' '}
          </p>
        </Field>
      )}

      {action.type === 'send_webhook' && <WebhookSigningSecret url={action.url} />}
    </div>
  )
}

/**
 * The secret this step signs its deliveries with, shown on request so the
 * receiver can verify them. It belongs to the URL, so it is hidden again
 * whenever the URL changes.
 */
export function WebhookSigningSecret({ url }: { url: string }) {
  const intl = useOptionalIntl()
  const [shown, setShown] = useState<{ url: string; secret: string } | null>(null)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const secret = shown?.url === url ? shown.secret : null

  const reveal = async () => {
    setLoading(true)
    setFailed(false)
    try {
      const result = await getWorkflowWebhookSecretFn({ data: { url } })
      setShown({ url, secret: result.secret })
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Field
      label={intl.formatMessage({
        id: 'admin.settings.integrations.statusSync.signingSecret',
        defaultMessage: 'Signing secret',
      })}
    >
      {secret ? (
        <div className="flex items-center gap-2">
          <Input
            readOnly
            value={secret}
            className="font-mono text-xs"
            aria-label={intl.formatMessage({
              id: 'admin.settings.integrations.statusSync.signingSecret',
              defaultMessage: 'Signing secret',
            })}
          />
          <CopyButton
            value={secret}
            aria-label={intl.formatMessage({
              id: 'admin.automation.inspector.copySigningSecret',
              defaultMessage: 'Copy signing secret',
            })}
          />
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={reveal}
          disabled={loading || !url.startsWith('https://')}
        >
          {' '}
          {intl.formatMessage({
            id: 'admin.automation.inspector.showSecret',
            defaultMessage: 'Show secret',
          })}{' '}
        </Button>
      )}
      <p className="mt-1 text-[11px] text-muted-foreground">
        {failed
          ? intl.formatMessage({
              id: 'admin.automation.inspector.couldNotLoadTheSecretCheckTheUrlAndTryAgain',
              defaultMessage: 'Could not load the secret. Check the URL and try again.',
            })
          : intl.formatMessage({
              id: 'admin.automation.inspector.verifyTheXQuackbackSignatureHeaderWithItAsForO',
              defaultMessage:
                'Verify the X-Quackback-Signature header with it, as for outgoing webhooks.',
            })}
      </p>
    </Field>
  )
}
