import { useQuery } from '@tanstack/react-query'
import type { IntlShape } from 'react-intl'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useFormatNumber } from '@/components/ui/format-number'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { quinnPerformanceQuery } from '@/lib/client/queries/assistant-analytics'
import { quinnToolMetricsQuery } from '@/lib/client/queries/assistant-tools-analytics'
import { copilotUsageMetricsQuery } from '@/lib/client/queries/assistant-copilot-analytics'
import type { DateRange } from '@/lib/client/queries/analytics'
import { cn } from '@/lib/shared/utils'
import { AnalyticsEmpty } from './analytics-empty'
import { LoadError } from './analytics-load-error'
import { AnalyticsStatRow } from './analytics-stat-row'
import { SectionSkeleton } from './analytics-skeletons'

/** What each tool did, as a catalog id and its English, keyed by tool name. */
const ACTION_LABELS: Record<string, { labelId: string; label: string }> = {
  search: { labelId: 'admin.analytics.ai.action.findAnswer', label: 'Find an answer' },
  // Historical ledger rows predate the tool's rename to `search`.
  search_knowledge: { labelId: 'admin.analytics.ai.action.findAnswer', label: 'Find an answer' },
  set_attribute: {
    labelId: 'admin.analytics.ai.action.updateCustomerDetails',
    label: 'Update customer details',
  },
  end_conversation: {
    labelId: 'admin.analytics.ai.action.endConversation',
    label: 'End a conversation',
  },
  create_ticket: { labelId: 'admin.analytics.ai.action.createTicket', label: 'Create a ticket' },
  capture_feedback: {
    labelId: 'admin.analytics.ai.action.captureFeedback',
    label: 'Capture feedback',
  },
  share_post: {
    labelId: 'admin.analytics.ai.action.shareFeedbackPost',
    label: 'Share a feedback post',
  },
}

function ActionLabel({ toolName }: { toolName: string }) {
  const intl = useOptionalIntl()
  const action = ACTION_LABELS[toolName]
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="cursor-help font-medium">
          {action
            ? intl.formatMessage({ id: action.labelId, defaultMessage: action.label })
            : intl.formatMessage({ id: 'admin.analytics.ai.action.generic', defaultMessage: 'Action' })}
        </span>
      </TooltipTrigger>
      <TooltipContent>
        {intl.formatMessage(
          {
            id: 'admin.analytics.ai.technicalName',
            defaultMessage: 'Technical name: {name}',
          },
          { name: toolName }
        )}
      </TooltipContent>
    </Tooltip>
  )
}

/** Quinn's outcome split as a proportional bar. System errors (a hand-off the
 *  platform forced, not Quinn's judgment) get a segment only when there were any. */
function OutcomeBar({
  intl,
  confirmed,
  assumed,
  escalated,
  pending,
  systemErrors,
}: {
  intl: IntlShape
  confirmed: number
  assumed: number
  escalated: number
  pending: number
  systemErrors: number
}) {
  const formatNumber = useFormatNumber()
  const items = [
    {
      key: 'confirmed',
      label: intl.formatMessage({
        id: 'admin.analytics.ai.outcome.resolvedConfirmed',
        defaultMessage: 'Resolved confirmed',
      }),
      value: confirmed,
      className: 'bg-success',
    },
    {
      key: 'assumed',
      label: intl.formatMessage({
        id: 'admin.analytics.ai.outcome.resolvedAssumed',
        defaultMessage: 'Resolved assumed',
      }),
      value: assumed,
      className: 'bg-success/50',
    },
    {
      key: 'escalated',
      label: intl.formatMessage({
        id: 'admin.analytics.ai.outcome.escalated',
        defaultMessage: 'Escalated',
      }),
      value: escalated,
      className: 'bg-warning',
    },
    {
      key: 'pending',
      label: intl.formatMessage({
        id: 'admin.analytics.ai.outcome.pending',
        defaultMessage: 'Pending',
      }),
      value: pending,
      className: 'bg-primary',
    },
    ...(systemErrors > 0
      ? [
          {
            key: 'systemErrors',
            label: intl.formatMessage({
              id: 'admin.analytics.ai.outcome.systemErrors',
              defaultMessage: 'System errors',
            }),
            value: systemErrors,
            className: 'bg-destructive',
          },
        ]
      : []),
  ]
  const total = items.reduce((sum, i) => sum + i.value, 0) || 1
  return (
    <div className="space-y-3">
      <div className="flex h-2 overflow-hidden rounded-full bg-muted">
        {items.map((i) => (
          <div
            key={i.key}
            className={i.className}
            style={{ width: `${(i.value / total) * 100}%` }}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1.5">
        {items.map((i) => (
          <div key={i.key} className="flex items-center gap-1.5 text-xs">
            <span className={cn('h-2 w-2 rounded-full', i.className)} />
            <span className="text-muted-foreground">{i.label}</span>
            <span className="font-medium tabular-nums text-foreground">
              {formatNumber(i.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** The Quinn section: headline figures, the outcome split, what Quinn did with
 *  its tools, and how the team used Copilot, all over one range. */
export function AnalyticsQuinnSection({
  range,
  periodLabel,
}: {
  range: DateRange
  periodLabel: string
}) {
  const intl = useOptionalIntl()
  const formatNumber = useFormatNumber()
  const performance = useQuery(quinnPerformanceQuery(range.from, range.to))
  const tools = useQuery(quinnToolMetricsQuery(range.from, range.to))
  const copilot = useQuery(copilotUsageMetricsQuery(range.from, range.to))

  const quinn = performance.data
  const toolList = tools.data ?? []
  const usage = copilot.data

  return (
    <div className="flex flex-col gap-6">
      {performance.isError ? (
        <Card className="overflow-hidden py-0">
          <LoadError
            message={intl.formatMessage({
              id: 'admin.analytics.ai.loadError',
              defaultMessage: 'AI agent results could not be loaded.',
            })}
            onRetry={() => void performance.refetch()}
          />
        </Card>
      ) : !quinn ? (
        <SectionSkeleton section="ai" />
      ) : quinn.involvements === 0 ? (
        <Card className="overflow-hidden">
          <AnalyticsEmpty
            messageId="admin.analytics.ai.noConversations"
            message="The AI agent hasn't handled any conversations this period"
          />
        </Card>
      ) : (
        <>
          <Card className="overflow-hidden py-0 gap-0">
            <AnalyticsStatRow
              stats={[
                {
                  label: intl.formatMessage({
                    id: 'admin.analytics.ai.conversationsInvolved',
                    defaultMessage: 'Conversations involved',
                  }),
                  value: formatNumber(quinn.involvements),
                  caption: intl.formatMessage(
                    {
                      id: 'admin.analytics.ai.percentOfConversations',
                      defaultMessage: '{rate}% of conversations',
                    },
                    { rate: quinn.involvementRate }
                  ),
                },
                {
                  label: intl.formatMessage({
                    id: 'admin.analytics.ai.resolved',
                    defaultMessage: 'Resolved',
                  }),
                  value: `${quinn.resolutionRate}%`,
                  caption: intl.formatMessage(
                    {
                      id: 'admin.analytics.ai.confirmedAssumed',
                      defaultMessage: '{confirmed} confirmed, {assumed} assumed',
                    },
                    {
                      confirmed: formatNumber(quinn.resolvedConfirmed),
                      assumed: formatNumber(quinn.resolvedAssumed),
                    }
                  ),
                },
                {
                  label: intl.formatMessage({
                    id: 'admin.analytics.ai.escalated',
                    defaultMessage: 'Escalated',
                  }),
                  value: `${quinn.escalationRate}%`,
                  caption: intl.formatMessage(
                    {
                      id: 'admin.analytics.ai.handedOff',
                      defaultMessage: '{count} handed off',
                    },
                    { count: formatNumber(quinn.handedOff) }
                  ),
                },
                {
                  label: intl.formatMessage({
                    id: 'admin.analytics.ai.csat',
                    defaultMessage: 'AI CSAT',
                  }),
                  value: quinn.csat.responseCount > 0 ? quinn.csat.avgRating.toFixed(1) : '-',
                  suffix: quinn.csat.responseCount > 0 ? '/ 5' : undefined,
                  caption:
                    quinn.csat.responseCount > 0
                      ? intl.formatMessage(
                          {
                            id: 'admin.analytics.ai.ratingCount',
                            defaultMessage: '{count, plural, one {# rating} other {# ratings}}',
                          },
                          { count: quinn.csat.responseCount }
                        )
                      : undefined,
                },
              ]}
            />
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>
                {intl.formatMessage({
                  id: 'admin.analytics.ai.outcomes',
                  defaultMessage: 'Outcomes',
                })}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <OutcomeBar
                intl={intl}
                confirmed={quinn.resolvedConfirmed}
                assumed={quinn.resolvedAssumed}
                escalated={quinn.handedOff}
                pending={quinn.pending}
                systemErrors={quinn.systemErrors}
              />
            </CardContent>
          </Card>
        </>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 md:items-start">
        <Card>
          <CardHeader>
            <CardTitle>
              {intl.formatMessage({ id: 'admin.analytics.ai.actions', defaultMessage: 'Actions' })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {tools.isError ? (
              <LoadError
                message={intl.formatMessage({
                  id: 'admin.analytics.ai.actionsLoadError',
                  defaultMessage: 'Actions could not be loaded.',
                })}
                onRetry={() => void tools.refetch()}
              />
            ) : tools.isSuccess && toolList.length === 0 ? (
              <AnalyticsEmpty
                messageId="admin.analytics.ai.noActions"
                message="No actions in this period"
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      {intl.formatMessage({
                        id: 'admin.analytics.ai.action',
                        defaultMessage: 'Action',
                      })}
                    </TableHead>
                    <TableHead className="text-right">
                      {intl.formatMessage({
                        id: 'admin.analytics.ai.attempted',
                        defaultMessage: 'Attempted',
                      })}
                    </TableHead>
                    <TableHead className="text-right">
                      {intl.formatMessage({
                        id: 'admin.analytics.ai.completed',
                        defaultMessage: 'Completed',
                      })}
                    </TableHead>
                    <TableHead className="text-right">
                      {intl.formatMessage({
                        id: 'admin.analytics.ai.failed',
                        defaultMessage: 'Failed',
                      })}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {toolList.map((tool) => (
                    <TableRow key={tool.toolName}>
                      <TableCell>
                        <ActionLabel toolName={tool.toolName} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {tool.succeeded + tool.failed + tool.denied}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{tool.succeeded}</TableCell>
                      <TableCell className="text-right tabular-nums">{tool.failed}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              {intl.formatMessage({ id: 'automation.nav.copilot', defaultMessage: 'Copilot' })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {copilot.isError ? (
              <LoadError
                message={intl.formatMessage({
                  id: 'admin.analytics.ai.copilotLoadError',
                  defaultMessage: 'Copilot usage could not be loaded.',
                })}
                onRetry={() => void copilot.refetch()}
              />
            ) : usage &&
              usage.totalQuestions +
                usage.totalTransforms +
                usage.totalSummaries +
                usage.actionsProposed ===
                0 ? (
              <AnalyticsEmpty
                messageId="admin.analytics.ai.noCopilotActivity"
                message="No Copilot activity in this period"
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      {intl.formatMessage({
                        id: 'admin.analytics.ai.activity',
                        defaultMessage: 'Activity',
                      })}
                    </TableHead>
                    <TableHead className="text-right">{periodLabel}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(
                    [
                      [
                        'admin.analytics.ai.questionsAnswered',
                        'Questions answered',
                        usage?.totalQuestions,
                      ],
                      [
                        'admin.analytics.ai.suggestionsUsed',
                        'Suggestions used',
                        usage?.totalInserted,
                      ],
                      [
                        'admin.analytics.ai.actionsProposed',
                        'Actions proposed',
                        usage?.actionsProposed,
                      ],
                      [
                        'admin.analytics.ai.actionsAccepted',
                        'Actions accepted',
                        usage?.actionsApproved,
                      ],
                    ] as const
                  ).map(([labelId, label, value]) => (
                    <TableRow key={labelId}>
                      <TableCell>
                        {intl.formatMessage({ id: labelId, defaultMessage: label })}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {typeof value === 'number' ? formatNumber(value) : '-'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
