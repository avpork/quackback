import { lazy, Suspense, useState } from 'react'
import { skipToken, useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { useLoaderData } from '@tanstack/react-router'
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/solid'
import type { BillingProjectionOverview } from '@/lib/server/domains/billing/projection-overview'
import type { BillingCatalogue, CustomerInvoice } from '@/lib/server/control-plane/client'
import { billingQueries } from '@/lib/client/queries/billing'
import { Badge } from '@/components/ui/badge'
import { Button, NewTabHint } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { useFormatNumber } from '@/components/ui/format-number'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { useLocalDateFormatter, type LocalDateFormatter } from '@/components/ui/local-date'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { cn } from '@/lib/shared/utils'
import { formatUsd } from '@/lib/shared/format-usd'
import { annualSavingsLabel } from '@/lib/shared/billing/checkout-path'
import {
  billingPlanAction,
  catalogueTrialDays,
  catalogueTrialedPlanIds,
  type BillingPlanAction,
  type PaidPlanId,
  isPlanDowngrade,
} from '@/lib/shared/billing/plan-action'
import { daysUntil } from '@/lib/shared/billing/trial-state'
import { planLimitsDateOptions, planLimitsDay } from '@/lib/shared/billing/plan-limits-copy'
import { checkoutPath } from '@/lib/shared/billing/checkout-path'
import { PLAN_LIMITS_PATH } from '@/lib/shared/billing/plan-limits-path'
import { SubscribeDialog } from './subscribe-dialog'
import { UsageMeter } from './usage-meter'
import { TrialExpiredBilling } from './trial-expired-billing'
import { INLINE_LINK } from '@/components/admin/settings/inline-link'
import type { PlanLimitsPage } from '@/lib/server/domains/plan-limits/plan-limits.page'
import type { IntlShape } from 'react-intl'

/** The downgrade dialog loads when it opens, so the page never ships the plan limits list. */
const PlanDowngradeDialog = lazy(() =>
  import('./free-downgrade-dialog').then((module) => ({ default: module.PlanDowngradeDialog }))
)

// Plan limits reach this page as data only (the admin loader's summary, kept
// fresh by the banner's query), never as code: the page imports nothing of
// theirs, so a workspace without plan billing ships nothing extra.

function isOver(limits: PlanLimitsPage | null | undefined): limits is PlanLimitsPage {
  return Boolean(limits?.enabled) && (limits?.phase === 'grace' || limits?.phase === 'enforced')
}

/** The summary the banner keeps fresh, else the one the admin loader read; null without plan billing. */
function usePlanLimits(): PlanLimitsPage | null {
  // The narrowed notice opens no Plan limits page, so this page links to none.
  const loaded = useLoaderData({
    from: '/admin',
    select: (data) =>
      data.planLimits && !('canViewPage' in data.planLimits) ? data.planLimits : null,
  })
  const live = useQuery<PlanLimitsPage | null>({
    queryKey: ['plan-limits', 'summary'],
    queryFn: skipToken,
  })
  return loaded ? (live.data ?? loaded) : null
}

/** Workspace-local presentation of the control-plane billing projection. */
export function BillingSettings() {
  const intl = useOptionalIntl()
  const { data: overview } = useSuspenseQuery(billingQueries.overview())
  const catalogue = useQuery(billingQueries.catalogue())
  const invoices = useQuery(billingQueries.invoices())
  const usage = useQuery(billingQueries.usage())
  const limits = usePlanLimits()
  if (!overview) return null
  return (
    <BillingPlansView
      intl={intl}
      overview={overview}
      catalogue={catalogue.data ?? null}
      catalogueError={catalogue.error instanceof Error ? catalogue.error.message : null}
      invoices={invoices.data ?? []}
      invoicesError={invoices.error instanceof Error ? invoices.error.message : null}
      usage={usage.data ?? []}
      limits={limits}
    />
  )
}

const STATUS_LABEL_IDS: Record<string, { id: string; defaultMessage: string }> = {
  trialing: { id: 'admin.settings.billing.status.trial', defaultMessage: 'Trial' },
  active: { id: 'admin.settings.billing.status.active', defaultMessage: 'Active' },
  past_due: { id: 'admin.settings.billing.status.pastDue', defaultMessage: 'Payment overdue' },
  canceled: { id: 'admin.settings.billing.status.canceled', defaultMessage: 'Cancelled' },
  paused: { id: 'admin.settings.billing.status.paused', defaultMessage: 'Paused' },
}

/** The status badge wording; an unknown status reads as given. */
function statusLabelFor(intl: IntlShape, status: string): string {
  const entry = STATUS_LABEL_IDS[status]
  return entry ? intl.formatMessage(entry) : status
}

export function BillingPlansView(props: {
  /**
   * Optional, and normally omitted: the component takes the surrounding intl
   * itself through `useOptionalIntl`, so a caller inside an IntlProvider (the app,
   * and the tests, which wrap in one) does not have to thread it down. It stays
   * accepted for callers that already hold one.
   */
  intl?: IntlShape
  overview: BillingProjectionOverview
  catalogue: BillingCatalogue | null
  catalogueError: string | null
  invoices: CustomerInvoice[]
  invoicesError: string | null
  usage?: Array<{ key: string; label: string; used: number; limit: number | null }>
  /** The plan limits state; rows over a cap link to the Plan limits page. */
  limits?: PlanLimitsPage | null
}) {
  const inheritedIntl = useOptionalIntl()
  const intl = props.intl ?? inheritedIntl
  const [period, setPeriod] = useState<'monthly' | 'annual'>('annual')
  const [subscribePlanId, setSubscribePlanId] = useState<PaidPlanId | null>(null)
  const { overview, catalogue } = props

  const subscribePlan = catalogue?.plans.find((plan) => plan.id === subscribePlanId)
  const trialDays = catalogueTrialDays(catalogue)
  const trialedPlanIds = catalogueTrialedPlanIds(catalogue)
  const savingsPlan =
    catalogue?.plans.find((plan) => plan.recommended) ??
    catalogue?.plans.find((plan) => plan.id !== 'free') ??
    null

  if (overview.trialEnded) {
    return (
      <TrialExpiredBilling
        overview={overview}
        catalogue={catalogue}
        catalogueError={props.catalogueError}
        limits={props.limits}
      />
    )
  }

  return (
    <div className="space-y-6">
      <CurrentPlanCard
        intl={intl}
        overview={overview}
        catalogue={catalogue}
        onSubscribe={setSubscribePlanId}
        overLimits={isOver(props.limits)}
      />

      <UsageCard intl={intl} overview={overview} usage={props.usage ?? []} limits={props.limits} />

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">
              {intl.formatMessage({
                id: 'admin.settings.billing.plans.title',
                defaultMessage: 'Plans',
              })}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {intl.formatMessage(
                {
                  id: 'admin.settings.billing.plans.description',
                  defaultMessage:
                    'Moving up applies now, billed pro-rata. Moving to a lower plan waits until the end of the current period. You can try each paid plan once for {days} days.',
                },
                { days: trialDays }
              )}
            </p>
          </div>
          <PeriodToggle
            intl={intl}
            value={period}
            savingsLabel={annualSavingsLabel(savingsPlan)}
            onChange={setPeriod}
          />
        </div>

        {props.catalogueError && (
          <p role="alert" className="text-[13px] text-destructive">
            {intl.formatMessage({
              id: 'admin.settings.billing.plans.loadError',
              defaultMessage: 'Couldn’t load plans.',
            })}{' '}
            {props.catalogueError}
          </p>
        )}

        {catalogue && (
          <div
            data-settings-card=""
            className="grid grid-cols-1 overflow-hidden rounded-xl border bg-card sm:grid-cols-2 xl:grid-cols-4"
          >
            {catalogue.plans.map((plan, index) => (
              <PlanCard
                intl={intl}
                key={plan.id}
                plan={plan}
                period={period}
                trialDays={trialDays}
                action={billingPlanAction(plan.id, overview, trialedPlanIds)}
                trialActive={overview.trialActive && overview.plan === plan.id}
                index={index}
                subscribeIsContinuation={Boolean(overview.trialActive || overview.trialEnded)}
                onSubscribe={setSubscribePlanId}
                currentPlanId={overview.plan}
              />
            ))}
          </div>
        )}
      </section>

      <AddOnsCard
        intl={intl}
        catalogue={catalogue}
        period={period}
        hideBranding={overview.hideBranding}
        canPurchase={overview.canUpgrade || overview.canManageBilling}
      />

      <section className="space-y-3">
        <h2 className="text-base font-semibold">
          {intl.formatMessage({
            id: 'admin.settings.billing.invoices.title',
            defaultMessage: 'Previous invoices',
          })}
        </h2>
        {props.invoicesError ? (
          <p role="alert" className="text-[13px] text-destructive">
            {intl.formatMessage({
              id: 'admin.settings.billing.invoices.loadError',
              defaultMessage: 'Couldn’t load invoices.',
            })}{' '}
            {props.invoicesError}
          </p>
        ) : props.invoices.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            {intl.formatMessage({
              id: 'admin.settings.billing.invoices.empty',
              defaultMessage: 'No invoices yet.',
            })}
            {overview.canManageBilling
              ? intl.formatMessage({
                  id: 'admin.settings.billing.invoices.manageHint',
                  defaultMessage: 'Past invoices also appear in Manage billing.',
                })
              : null}
          </p>
        ) : (
          <InvoiceList intl={intl} invoices={props.invoices} />
        )}
      </section>

      {subscribePlan && subscribePlan.id !== 'free' ? (
        <SubscribeDialog
          open
          plan={subscribePlan}
          endsTrial={Boolean(overview.trialActive || overview.trialEnded)}
          period={period}
          onOpenChange={(open) => {
            if (!open) setSubscribePlanId(null)
          }}
        />
      ) : null}
    </div>
  )
}

function CurrentPlanCard(props: {
  intl: IntlShape
  overview: BillingProjectionOverview
  catalogue: BillingCatalogue | null
  onSubscribe: (planId: PaidPlanId) => void
  overLimits?: boolean
}) {
  const { intl, overview, catalogue } = props
  const format = useLocalDateFormatter()
  const purchased = overview.seats?.purchased ?? null
  const showSeats = purchased != null
  const trialPlanName =
    overview.trialPlanName && overview.trialPlanName !== 'Free' ? overview.trialPlanName : null
  const subscribePlanId = overview.trialPlanId ?? (overview.plan !== 'free' ? overview.plan : null)
  const canSubscribe = Boolean(
    overview.canUpgrade &&
    subscribePlanId &&
    (overview.trialActive || overview.trialEnded) &&
    catalogue?.plans.some((entry) => entry.id === subscribePlanId)
  )
  // canSubscribe requires this catalogue entry, so the button always names a plan.
  const subscribePlanName =
    catalogue?.plans.find((entry) => entry.id === subscribePlanId)?.name ?? trialPlanName
  const daysLeft =
    overview.trialActive && overview.trialExpiresAt ? daysUntil(overview.trialExpiresAt) : null
  const statusLabel = overview.trialActive
    ? intl.formatMessage({ id: 'admin.settings.billing.status.trial', defaultMessage: 'Trial' })
    : overview.trialEnded
      ? intl.formatMessage({
          id: 'admin.settings.billing.status.trialEnded',
          defaultMessage: 'Trial ended',
        })
      : overview.status
        ? statusLabelFor(intl, overview.status)
        : null
  const date = (iso: string) => formatDate(format, iso)
  const renewalBits: string[] = []
  if (overview.trialActive && overview.trialExpiresAt) {
    renewalBits.push(
      daysLeft === 0
        ? intl.formatMessage(
            {
              id: 'admin.settings.billing.renewal.trialEndsToday',
              defaultMessage: 'Trial ends {date} (ends today)',
            },
            { date: date(overview.trialExpiresAt) }
          )
        : daysLeft === null
          ? intl.formatMessage(
              {
                id: 'admin.settings.billing.renewal.trialEnds',
                defaultMessage: 'Trial ends {date}',
              },
              { date: date(overview.trialExpiresAt) }
            )
          : intl.formatMessage(
              {
                id: 'admin.settings.billing.renewal.trialEndsIn',
                defaultMessage:
                  'Trial ends {date} ({days, plural, one {# day} other {# days}} left)',
              },
              { date: date(overview.trialExpiresAt), days: daysLeft }
            )
    )
  } else if (overview.trialEnded && overview.trialExpiresAt) {
    renewalBits.push(
      trialPlanName
        ? intl.formatMessage(
            {
              id: 'admin.settings.billing.renewal.trialEndedPlan',
              defaultMessage: 'Your {plan} trial ended {date}. Everything you built is still here.',
            },
            { plan: trialPlanName, date: date(overview.trialExpiresAt) }
          )
        : intl.formatMessage(
            {
              id: 'admin.settings.billing.renewal.trialEnded',
              defaultMessage: 'Your trial ended {date}. Everything you built is still here.',
            },
            { date: date(overview.trialExpiresAt) }
          )
    )
  } else if (overview.cancellationAt) {
    renewalBits.push(
      intl.formatMessage(
        {
          id: 'admin.settings.billing.renewal.paidThrough',
          defaultMessage: 'Paid through {date}',
        },
        { date: date(overview.cancellationAt) }
      )
    )
  } else if (overview.renewalAt) {
    renewalBits.push(
      intl.formatMessage(
        { id: 'admin.settings.billing.renewal.renews', defaultMessage: 'Renews {date}' },
        { date: date(overview.renewalAt) }
      )
    )
  }
  return (
    <section data-settings-card="" className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-start justify-between gap-3 px-6 py-5">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold">{overview.planName}</h2>
            {statusLabel ? (
              <Badge size="sm" variant="secondary">
                {statusLabel}
              </Badge>
            ) : null}
            {props.overLimits ? (
              <Badge size="sm" variant="destructive">
                {intl.formatMessage({
                  id: 'admin.settings.billing.overLimits.badge',
                  defaultMessage: 'Over limits',
                })}
              </Badge>
            ) : null}
          </div>
          {renewalBits.length > 0 ? (
            <p className="text-[13px] text-muted-foreground">{renewalBits.join(' · ')}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {props.overLimits ? (
            <Button size="sm" variant="outline" asChild>
              <a href={PLAN_LIMITS_PATH}>
                {intl.formatMessage({
                  id: 'admin.settings.billing.seePlanLimits',
                  defaultMessage: 'See plan limits',
                })}
              </a>
            </Button>
          ) : null}
          {canSubscribe && subscribePlanId ? (
            <Button size="sm" type="button" onClick={() => props.onSubscribe(subscribePlanId)}>
              {intl.formatMessage(
                {
                  id: 'admin.settings.billing.upgradeTo',
                  defaultMessage: 'Upgrade to {plan}',
                },
                { plan: subscribePlanName }
              )}
            </Button>
          ) : null}
          {overview.canManageBilling ? (
            <PortalButton
              label={intl.formatMessage({
                id: 'admin.settings.billing.manageBilling',
                defaultMessage: 'Manage billing',
              })}
            />
          ) : null}
        </div>
      </div>
      {overview.trialActive ? (
        <TrialSeatsRow intl={intl} overview={overview} />
      ) : overview.trialEnded ? (
        <EndedSeatsRow intl={intl} overview={overview} />
      ) : showSeats ? (
        <SeatsBlock intl={intl} overview={overview} purchased={purchased} />
      ) : null}
    </section>
  )
}

function TrialSeatsRow(props: { intl: IntlShape; overview: BillingProjectionOverview }) {
  const { intl } = props
  const seats = props.overview.seats
  const used = seats?.used ?? 0
  const cap = seats?.limit
  const planName = props.overview.planName
  const included =
    cap === null
      ? intl.formatMessage(
          {
            id: 'admin.settings.billing.seats.unlimited',
            defaultMessage: 'Unlimited seats included with {plan}',
          },
          { plan: planName }
        )
      : typeof cap === 'number'
        ? intl.formatMessage(
            {
              id: 'admin.settings.billing.seats.includedOfCap',
              defaultMessage: '{used} of {cap} seats included with {plan}',
            },
            { used, cap, plan: planName }
          )
        : intl.formatMessage(
            {
              id: 'admin.settings.billing.seats.includedCount',
              defaultMessage: '{used, plural, one {# seat} other {# seats}} included with {plan}',
            },
            { used, plan: planName }
          )
  return (
    <div className="border-t border-border/50 px-6 py-5">
      <p className="text-[13px] text-muted-foreground">{included}</p>
    </div>
  )
}

function EndedSeatsRow(props: { intl: IntlShape; overview: BillingProjectionOverview }) {
  const { intl } = props
  const seats = props.overview.seats
  const used = seats?.used ?? 0
  const cap = 1
  return (
    <div className="flex flex-col gap-2.5 border-t border-border/50 px-6 py-5">
      <div className="flex items-baseline justify-between gap-3">
        <div className="text-[13px] font-medium">
          {intl.formatMessage({
            id: 'admin.settings.billing.seats.teamSeats',
            defaultMessage: 'Team seats',
          })}
        </div>
        <div className="font-mono text-[12px] text-muted-foreground tabular-nums">
          {intl.formatMessage(
            {
              id: 'admin.settings.billing.seats.usedOf',
              defaultMessage: '{used} of {cap} used',
            },
            { used, cap }
          )}
        </div>
      </div>
      <Progress value={used} max={cap} />
      <p className="text-[12px] text-muted-foreground">
        {intl.formatMessage({
          id: 'admin.settings.billing.seats.everyoneKeepsAccess',
          defaultMessage:
            'Everyone keeps access. New invites pause until you continue with a paid plan.',
        })}
      </p>
    </div>
  )
}

function SeatsBlock(props: {
  intl: IntlShape
  overview: BillingProjectionOverview
  purchased: number
}) {
  const { intl } = props
  const seats = props.overview.seats
  const used = seats?.used ?? 0
  const members = seats?.members ?? used
  const pending = seats?.pending ?? 0
  const available = Math.max(0, props.purchased - used)
  return (
    <div className="flex flex-col gap-2.5 border-t border-border/50 px-6 py-5">
      <div className="flex items-baseline justify-between gap-3">
        <div className="text-[13px] font-medium">
          {intl.formatMessage({
            id: 'admin.settings.billing.seats.teamSeats',
            defaultMessage: 'Team seats',
          })}
        </div>
        <div className="font-mono text-[12px] text-muted-foreground tabular-nums">
          {intl.formatMessage(
            {
              id: 'admin.settings.billing.seats.usedOf',
              defaultMessage: '{used} of {cap} used',
            },
            { used, cap: props.purchased }
          )}
        </div>
      </div>
      <Progress value={used} max={Math.max(props.purchased, 1)} />
      <div className="text-[12px] text-muted-foreground">
        {intl.formatMessage(
          {
            id: 'admin.settings.billing.seats.breakdown',
            defaultMessage:
              '{members, plural, one {# member} other {# members}} · {pending, plural, one {# pending invite} other {# pending invites}} · {available, plural, one {# seat} other {# seats}} available',
          },
          { members, pending, available }
        )}
      </div>
      <p className="text-[12px] text-muted-foreground">
        {intl.formatMessage({
          id: 'admin.settings.billing.seats.eachMemberUsesSeat',
          defaultMessage: 'Each member or pending invite uses a seat.',
        })}
      </p>
    </div>
  )
}

/** Seats live on the current-plan card; Quinn tokens are the usage meter. */
const USAGE_CARD_SKIP = new Set(['maxTeamSeats', 'aiTokensPerMonth'])

function usageMeterLabel(
  intl: IntlShape,
  line: { key: string; label: string; labelId?: string }
): string {
  const known = USAGE_METER_LABEL_IDS[line.key]
  if (known) return intl.formatMessage(known)
  if (line.labelId) return intl.formatMessage({ id: line.labelId, defaultMessage: line.label })
  return line.label.charAt(0).toUpperCase() + line.label.slice(1)
}

const USAGE_METER_LABEL_IDS: Record<string, { id: string; defaultMessage: string }> = {
  emailsPerMonth: { id: 'admin.settings.billing.usage.emails.label', defaultMessage: 'Emails' },
  apiRequestsPerMonth: {
    id: 'admin.settings.billing.usage.api.label',
    defaultMessage: 'API requests',
  },
}

const USAGE_METER_DESCRIPTION_IDS: Record<string, { id: string; defaultMessage: string }> = {
  emailsPerMonth: {
    id: 'admin.settings.billing.usage.emails.description',
    defaultMessage: 'Changelog and status-page mail this month.',
  },
  apiRequestsPerMonth: {
    id: 'admin.settings.billing.usage.api.description',
    defaultMessage: 'REST API calls this month.',
  },
  maxStatusComponents: {
    id: 'admin.settings.billing.usage.maxStatusComponents',
    defaultMessage: 'Active components on the status page.',
  },
  maxCustomRoles: {
    id: 'admin.settings.billing.usage.maxCustomRoles',
    defaultMessage: 'Roles beyond Owner, Admin, and Member.',
  },
  maxSendingDomains: {
    id: 'admin.settings.billing.usage.maxSendingDomains',
    defaultMessage: 'Configured sending domains, including pending ones.',
  },
  maxBoards: {
    id: 'admin.settings.billing.usage.maxBoards',
    defaultMessage: 'Public and private boards.',
  },
  maxPosts: {
    id: 'admin.settings.billing.usage.maxPosts',
    defaultMessage: 'Feedback posts across all boards.',
  },
}

function usageMeterDescription(intl: IntlShape, key: string): string | undefined {
  const known = USAGE_METER_DESCRIPTION_IDS[key]
  return known ? intl.formatMessage(known) : undefined
}

function UsageCard(props: {
  intl: IntlShape
  overview: BillingProjectionOverview
  usage: Array<{ key: string; label: string; used: number; limit: number | null }>
  limits?: PlanLimitsPage | null
}) {
  const { intl } = props
  const format = useLocalDateFormatter()
  const emails = props.usage.find((line) => line.key === 'emailsPerMonth')
  const api = props.usage.find((line) => line.key === 'apiRequestsPerMonth')
  // With plan limits on, a cap that needs a fix links to the Plan limits page,
  // and a cap that is over without needing one (posts) says what stops.
  const over = isOver(props.limits) ? props.limits : null
  const overKeys = new Set<string>(over?.issues.map((issue) => issue.key) ?? [])
  const infoKeys = new Set<string>(
    props.limits?.enabled ? props.limits.infoRows.map((row) => row.key) : []
  )
  const fixByDay =
    over?.phase === 'grace' && over.deadlineDay ? planLimitsDay(over.deadlineDay) : null
  const fixBy = fixByDay
    ? format(
        fixByDay,
        planLimitsDateOptions(fixByDay, { day: 'numeric', month: 'short', timeZone: 'UTC' })
      )
    : null
  const inventory = props.usage.filter(
    (line) =>
      line.limit != null &&
      (!USAGE_CARD_SKIP.has(line.key) || overKeys.has(line.key)) &&
      line.key !== 'emailsPerMonth' &&
      line.key !== 'apiRequestsPerMonth'
  )
  const formatNumber = useFormatNumber()
  const ai = props.overview.ai
  const hasAi = ai != null && (ai.includedCents > 0 || ai.extraCents > 0)
  const hasEmails = emails != null && emails.limit != null
  const hasApi = api != null && api.limit != null
  if (!hasAi && !hasEmails && !hasApi && inventory.length === 0) return null

  const reset = nextMonthResetLabel(format)
  // A trial's AI allowance runs to the trial end, not the calendar month.
  const aiReset = ai?.resetsAt
    ? intl.formatMessage(
        { id: 'admin.billing.aiResets', defaultMessage: 'Resets {date}' },
        { date: format(new Date(ai.resetsAt), { month: 'short', day: 'numeric' }) }
      )
    : null
  const aiCap = ai ? (ai.includedCents > 0 ? ai.includedCents : ai.extraCents) : 0
  const aiUsed = ai ? Math.min(ai.usedCents, aiCap) : 0
  const aiPercent = aiCap > 0 ? Math.min(100, Math.round((aiUsed / aiCap) * 100)) : 0
  const hasMonthly = (hasAi && !aiReset) || hasEmails || hasApi

  return (
    <section data-settings-card="" className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center justify-between border-b border-border/50 px-6 py-4">
        <h2 className="text-base font-semibold">
          {intl.formatMessage({
            id: 'admin.settings.billing.usage.title',
            defaultMessage: 'Usage',
          })}
        </h2>
        {hasMonthly ? (
          <div className="text-[12px] text-muted-foreground">
            {intl.formatMessage(
              {
                id: 'admin.settings.billing.usage.monthlyReset',
                defaultMessage: 'Monthly meters reset {date}',
              },
              { date: reset }
            )}
          </div>
        ) : null}
      </div>
      <div className="divide-y divide-border/50">
        {hasAi && ai ? (
          <div className="px-6 py-4">
            <UsageMeter
              label={intl.formatMessage({
                id: 'admin.settings.billing.usage.ai.label',
                defaultMessage: 'AI usage',
              })}
              description={[
                intl.formatMessage(
                  ai.extraCents > 0
                    ? {
                        id: 'admin.settings.billing.usage.ai.includedThenCredit',
                        defaultMessage: 'Included usage is used first, then extra credit.',
                      }
                    : {
                        id: 'admin.settings.billing.usage.ai.includedThisPeriod',
                        defaultMessage: 'Included usage this period.',
                      }
                ),
                aiReset,
              ]
                .filter(Boolean)
                .join(' ')}
              valueText={intl.formatMessage(
                {
                  id: 'admin.settings.billing.usage.ai.value',
                  defaultMessage: '{percent}% used this period',
                },
                { percent: aiPercent }
              )}
              used={aiUsed}
              limit={aiCap}
            />
          </div>
        ) : null}
        {hasEmails && emails && emails.limit != null ? (
          <div className="px-6 py-4">
            <UsageMeter
              label={usageMeterLabel(intl, emails)}
              description={usageMeterDescription(intl, 'emailsPerMonth')}
              valueText={`${formatNumber(emails.used)} of ${formatNumber(emails.limit)}`}
              used={emails.used}
              limit={emails.limit}
              note={emails.used >= emails.limit ? <EmailsPausedNotice resetsOn={reset} /> : null}
            />
          </div>
        ) : null}
        {hasApi && api && api.limit != null ? (
          <div className="px-6 py-4">
            <UsageMeter
              label={usageMeterLabel(intl, api)}
              description={usageMeterDescription(intl, 'apiRequestsPerMonth')}
              valueText={`${formatNumber(api.used)} of ${formatNumber(api.limit)}`}
              used={api.used}
              limit={api.limit}
            />
          </div>
        ) : null}
        {inventory.map((line) =>
          line.limit != null ? (
            <div key={line.key} className="px-6 py-4">
              <UsageMeter
                label={usageMeterLabel(intl, line)}
                description={
                  infoKeys.has(line.key) && line.key === 'maxPosts'
                    ? intl.formatMessage(
                        {
                          id: 'admin.settings.billing.usage.postsStopAt',
                          defaultMessage: 'New posts stop at {limit}. Existing posts stay.',
                        },
                        { limit: formatNumber(line.limit) }
                      )
                    : usageMeterDescription(intl, line.key)
                }
                valueText={
                  overKeys.has(line.key) && fixBy
                    ? `${formatNumber(line.used)} of ${formatNumber(line.limit)} · fix by ${fixBy}`
                    : `${formatNumber(line.used)} of ${formatNumber(line.limit)}`
                }
                used={line.used}
                limit={line.limit}
                href={overKeys.has(line.key) ? PLAN_LIMITS_PATH : undefined}
                tone={
                  overKeys.has(line.key)
                    ? 'over'
                    : infoKeys.has(line.key) && line.key === 'maxPosts'
                      ? 'muted'
                      : undefined
                }
                badge={
                  overKeys.has(line.key) ? (
                    <Badge size="sm" variant="destructive">
                      {intl.formatMessage({
                        id: 'admin.settings.billing.usage.overLimit',
                        defaultMessage: 'Over limit',
                      })}
                    </Badge>
                  ) : null
                }
              />
            </div>
          ) : null
        )}
      </div>
    </section>
  )
}

/** The line under the emails meter once the month's allowance is used up. */
export function EmailsPausedNotice(props: { resetsOn: string | null }) {
  const intl = useOptionalIntl()
  const text = props.resetsOn
    ? intl.formatMessage(
        {
          id: 'admin.billing.emailsPausedUntilResetDate',
          defaultMessage:
            'Changelog and status page emails are paused until your allowance resets on {date}. Sign-in and support emails still send.',
        },
        { date: props.resetsOn }
      )
    : intl.formatMessage({
        id: 'admin.billing.emailsPausedUntilReset',
        defaultMessage:
          'Changelog and status page emails are paused until your allowance resets. Sign-in and support emails still send.',
      })
  return <>{text}</>
}

function AddOnsCard(props: {
  intl: IntlShape
  catalogue: BillingCatalogue | null
  period: 'monthly' | 'annual'
  hideBranding: boolean
  canPurchase: boolean
}) {
  const { intl } = props
  const branding = props.catalogue?.brandingRemoval
  if (!branding) return null
  const price =
    props.period === 'annual'
      ? `${formatUsd(branding.annualCents, 0)}/yr`
      : `${formatUsd(branding.monthlyCents, 0)}/mo`
  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold">
        {intl.formatMessage({
          id: 'admin.settings.billing.addOns.title',
          defaultMessage: 'Add-ons',
        })}
      </h2>
      <div data-settings-card="" className="overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <div className="text-[13px] font-medium">
              {intl.formatMessage({
                id: 'admin.settings.billing.branding.removeTitle',
                defaultMessage: 'Remove Quackback branding',
              })}
            </div>
            <div className="text-[12px] text-muted-foreground">
              {intl.formatMessage(
                {
                  id: 'admin.settings.billing.branding.removeDescription',
                  defaultMessage:
                    'Hide "Powered by Quackback" on the portal, widget, and emails. {price}.',
                },
                { price }
              )}
            </div>
          </div>
          {props.hideBranding ? (
            <form method="post" action="/api/billing/session">
              <input type="hidden" name="action" value="branding-remove" />
              <Button type="submit" size="sm" variant="outline">
                {intl.formatMessage({
                  id: 'admin.settings.billing.branding.remove',
                  defaultMessage: 'Remove',
                })}
              </Button>
            </form>
          ) : props.canPurchase ? (
            <form method="post" action="/api/billing/session">
              <input type="hidden" name="action" value="branding" />
              <input type="hidden" name="billingPeriod" value={props.period} />
              <Button type="submit" size="sm" variant="outline">
                {intl.formatMessage({
                  id: 'admin.settings.billing.branding.add',
                  defaultMessage: 'Add',
                })}
              </Button>
            </form>
          ) : (
            <Button type="button" size="sm" variant="outline" disabled>
              {intl.formatMessage({
                id: 'admin.settings.billing.branding.add',
                defaultMessage: 'Add',
              })}
            </Button>
          )}
        </div>
      </div>
    </section>
  )
}

/** The calendar-month meters reset at 00:00 UTC on the 1st, so name that day in UTC. */
function nextMonthResetLabel(format: LocalDateFormatter): string {
  const now = new Date()
  const reset = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
  return format(reset, { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

function PlanCard(props: {
  intl: IntlShape
  plan: BillingCatalogue['plans'][number]
  period: 'monthly' | 'annual'
  trialDays: number
  action: BillingPlanAction
  trialActive: boolean
  index: number
  subscribeIsContinuation: boolean
  onSubscribe: (planId: PaidPlanId) => void
  currentPlanId?: string | null
}) {
  const { intl, plan, period, action } = props
  const isAnnual = period === 'annual'
  const monthlyCents = isAnnual ? Math.round(plan.priceYearlyCents / 12) : plan.priceMonthlyCents
  const unit = '/mo'
  const current = action.kind === 'current'

  return (
    <article
      className={cn(
        'flex flex-col p-5',
        props.index > 0 && 'border-t border-border/50 sm:border-t-0',
        props.index % 2 === 1 && 'sm:border-l sm:border-border/50',
        props.index > 0 && 'xl:border-l xl:border-border/50',
        current && 'bg-muted/30 ring-1 ring-inset ring-foreground/15',
        plan.recommended && !current && 'bg-primary/5'
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-sm font-semibold">{plan.name}</h3>
            {props.trialActive ? (
              <Badge size="sm" variant="secondary">
                {intl.formatMessage({
                  id: 'admin.settings.billing.status.trial',
                  defaultMessage: 'Trial',
                })}
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{plan.bestFor}</p>
          <a
            href="https://quackback.io/pricing"
            target="_blank"
            rel="noreferrer"
            className={`${INLINE_LINK} mt-1 inline-flex items-center gap-1 text-[13px]`}
          >
            {intl.formatMessage({
              id: 'admin.settings.billing.compareFeatures',
              defaultMessage: 'View & compare features',
            })}
            <NewTabHint />
          </a>
        </div>
        <p className="shrink-0 text-right">
          <span className="text-lg font-semibold tracking-tight tabular-nums">
            {formatUsd(monthlyCents, 0)}
          </span>
          <span className="block text-[12px] text-muted-foreground">{unit}</span>
        </p>
      </div>
      {plan.id !== 'free' && (
        <p className="mt-1 text-[12px] text-muted-foreground">
          {isAnnual
            ? intl.formatMessage(
                {
                  id: 'admin.settings.billing.plan.billedYearlyAmount',
                  defaultMessage: '{amount} billed yearly',
                },
                { amount: formatUsd(plan.priceYearlyCents, 0) }
              )
            : intl.formatMessage({
                id: 'admin.settings.billing.plan.billedMonthly',
                defaultMessage: 'billed monthly',
              })}
        </p>
      )}
      <div className="mt-5">
        <PlanActionButton
          intl={intl}
          action={action}
          planName={plan.name}
          trialDays={props.trialDays}
          period={period}
          subscribeIsContinuation={props.subscribeIsContinuation}
          onSubscribe={props.onSubscribe}
          currentPlanId={props.currentPlanId}
        />
      </div>
    </article>
  )
}

function PlanActionButton(props: {
  intl: IntlShape
  action: BillingPlanAction
  planName: string
  trialDays: number
  period: 'monthly' | 'annual'
  subscribeIsContinuation: boolean
  onSubscribe: (planId: PaidPlanId) => void
  currentPlanId?: string | null
}) {
  const { intl, action } = props
  if (action.kind === 'current') {
    return (
      <Button size="sm" variant="outline" className="w-full" disabled>
        {intl.formatMessage({
          id: 'admin.settings.billing.currentPlan',
          defaultMessage: 'Current plan',
        })}
      </Button>
    )
  }
  if (action.kind === 'unavailable') {
    return (
      <Button size="sm" variant="outline" className="w-full" disabled>
        {props.planName === 'Free'
          ? intl.formatMessage({
              id: 'admin.settings.billing.downgradeToFree',
              defaultMessage: 'Downgrade to Free',
            })
          : intl.formatMessage(
              {
                id: 'admin.settings.billing.upgradeTo',
                defaultMessage: 'Upgrade to {plan}',
              },
              { plan: props.planName }
            )}
      </Button>
    )
  }
  if (action.kind === 'trial') {
    return (
      <TrialButton
        intl={intl}
        planId={action.planId}
        planName={props.planName}
        trialDays={props.trialDays}
      />
    )
  }
  if (action.kind === 'downgrade') {
    return <DowngradeButton intl={intl} planId={action.planId} planName={props.planName} />
  }
  if (action.kind === 'subscribe') {
    return (
      <Button
        size="sm"
        type="button"
        className="w-full"
        variant="outline"
        onClick={() => props.onSubscribe(action.planId)}
      >
        {/* Paying after a trial upgrades from the trial, whichever plan was trialed. */}
        {!props.subscribeIsContinuation &&
        props.currentPlanId &&
        isPlanDowngrade(props.currentPlanId, action.planId)
          ? intl.formatMessage(
              {
                id: 'admin.settings.billing.downgradeTo',
                defaultMessage: 'Downgrade to {plan}',
              },
              { plan: props.planName }
            )
          : intl.formatMessage(
              {
                id: 'admin.settings.billing.upgradeTo',
                defaultMessage: 'Upgrade to {plan}',
              },
              { plan: props.planName }
            )}
      </Button>
    )
  }
  return (
    <Button size="sm" className="w-full" variant="outline" asChild>
      <a
        href={checkoutPath({
          plan: action.planId,
          period: props.period,
        })}
      >
        {intl.formatMessage(
          { id: 'admin.settings.billing.upgradeTo', defaultMessage: 'Upgrade to {plan}' },
          { plan: props.planName }
        )}
      </a>
    </Button>
  )
}

function TrialButton(props: {
  intl: IntlShape
  planId: PaidPlanId
  planName: string
  trialDays: number
}) {
  const { intl } = props
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        size="sm"
        type="button"
        variant="outline"
        className="w-full"
        onClick={() => setOpen(true)}
      >
        {intl.formatMessage(
          {
            id: 'admin.settings.billing.trial.startDays',
            defaultMessage: 'Start {days}-day trial',
          },
          { days: props.trialDays }
        )}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={intl.formatMessage(
          {
            id: 'admin.settings.billing.trial.confirmTitle',
            defaultMessage: 'Try {plan} for {days} days?',
          },
          { plan: props.planName, days: props.trialDays }
        )}
        description={intl.formatMessage(
          {
            id: 'admin.settings.billing.trial.confirmDescription',
            defaultMessage:
              'You’ll have {plan} for {days} days. When it ends you continue on Free with everything you have built. Each paid plan can be tried once.',
          },
          { plan: props.planName, days: props.trialDays }
        )}
        confirmLabel={intl.formatMessage(
          {
            id: 'admin.settings.billing.trial.confirmStart',
            defaultMessage: 'Start {plan} trial',
          },
          { plan: props.planName }
        )}
        onConfirm={() => {
          const form = document.getElementById(`trial-${props.planId}`) as HTMLFormElement | null
          form?.requestSubmit()
        }}
      />
      <form
        id={`trial-${props.planId}`}
        method="post"
        action="/api/billing/trial"
        className="hidden"
      >
        <input type="hidden" name="planId" value={props.planId} />
      </form>
    </>
  )
}

function DowngradeButton(props: { intl: IntlShape; planId: string; planName: string }) {
  const { intl } = props
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        size="sm"
        type="button"
        variant="outline"
        className="w-full"
        onClick={() => setOpen(true)}
      >
        {intl.formatMessage(
          { id: 'admin.settings.billing.downgradeTo', defaultMessage: 'Downgrade to {plan}' },
          { plan: props.planName }
        )}
      </Button>
      {open ? (
        <Suspense fallback={null}>
          <PlanDowngradeDialog
            open
            onOpenChange={setOpen}
            planId={props.planId}
            planName={props.planName}
          />
        </Suspense>
      ) : null}
    </>
  )
}

function PeriodToggle(props: {
  intl: IntlShape
  value: 'monthly' | 'annual'
  savingsLabel: string | null
  onChange: (next: 'monthly' | 'annual') => void
}) {
  const { intl } = props
  return (
    <div
      role="radiogroup"
      aria-label={intl.formatMessage({
        id: 'admin.settings.billing.period.ariaLabel',
        defaultMessage: 'Billing period',
      })}
      className="inline-flex items-center rounded-full border border-border/50 bg-muted/30 p-0.5"
    >
      {(['annual', 'monthly'] as const).map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={props.value === option}
          onClick={() => props.onChange(option)}
          className={cn(
            'inline-flex h-8 items-center rounded-full px-3 text-[13px] font-medium',
            props.value === option
              ? 'bg-background text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {option === 'annual'
            ? intl.formatMessage({
                id: 'admin.settings.billing.period.annual',
                defaultMessage: 'Annual',
              })
            : intl.formatMessage({
                id: 'admin.settings.billing.period.monthly',
                defaultMessage: 'Monthly',
              })}
          {option === 'annual' && props.savingsLabel ? (
            <span className="ms-1.5 text-[11px] font-semibold text-primary">
              {props.savingsLabel}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  )
}

function InvoiceList({ intl, invoices }: { intl: IntlShape; invoices: CustomerInvoice[] }) {
  const format = useLocalDateFormatter()
  return (
    <ul
      data-settings-card=""
      className="divide-y divide-border/50 rounded-xl border border-border/50"
    >
      {invoices.map((invoice) => (
        <li key={invoice.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
          <span className="min-w-0 flex-1 truncate font-medium">
            {invoice.number ??
              intl.formatMessage({
                id: 'admin.settings.billing.invoice.fallbackNumber',
                defaultMessage: 'Invoice',
              })}
          </span>
          <span className="hidden text-muted-foreground sm:inline">
            {formatDate(format, invoice.createdAt)}
          </span>
          <span className="tabular-nums">{formatUsd(invoice.amountCents, 2)}</span>
          <span className="hidden capitalize text-muted-foreground md:inline">
            {invoice.status}
          </span>
          {invoice.hostedUrl ? (
            <a
              href={invoice.hostedUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex text-muted-foreground hover:text-foreground"
              aria-label={intl.formatMessage({
                id: 'admin.settings.billing.invoice.view',
                defaultMessage: 'View invoice',
              })}
            >
              <ArrowTopRightOnSquareIcon className="size-3.5" />
            </a>
          ) : (
            <span className="size-3.5" />
          )}
        </li>
      ))}
    </ul>
  )
}

function PortalButton(props: { label: string }) {
  return (
    <form method="post" action="/api/billing/session">
      <input type="hidden" name="action" value="portal" />
      <Button size="sm" type="submit" variant="outline">
        {props.label}
        <ArrowTopRightOnSquareIcon className="size-3.5" />
      </Button>
    </form>
  )
}

/** e.g. "Oct 1, 2026"; a value that is not a date reads as given. */
function formatDate(format: LocalDateFormatter, iso: string): string {
  return format(iso, { year: 'numeric', month: 'short', day: 'numeric' }) || iso
}
