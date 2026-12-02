import { lazy, Suspense, useId, useState } from 'react'
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/solid'
import type { BillingProjectionOverview } from '@/lib/server/domains/billing/projection-overview'
import type { BillingCatalogue } from '@/lib/server/control-plane/client'
import { Badge } from '@/components/ui/badge'
import { Button, NewTabHint } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { cn } from '@/lib/shared/utils'
import { formatUsd } from '@/lib/shared/format-usd'
import {
  billingPlanAction,
  catalogueTrialDays,
  catalogueTrialedPlanIds,
  type BillingPlanAction,
  type PaidPlanId,
} from '@/lib/shared/billing/plan-action'
import {
  annualSavingsLabel,
  checkoutSummary,
  isPaidPlanId,
  type BillingPeriod,
} from '@/lib/shared/billing/checkout-path'
import { INLINE_LINK } from '@/components/admin/settings/inline-link'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import type { IntlShape } from 'react-intl'

/** The downgrade dialog loads when it opens, so the page never ships the plan limits list. */
const PlanDowngradeDialog = lazy(() =>
  import('./free-downgrade-dialog').then((module) => ({ default: module.PlanDowngradeDialog }))
)
const FreeDowngradeDialog = lazy(() =>
  import('./free-downgrade-dialog').then((module) => ({ default: module.FreeDowngradeDialog }))
)

type CataloguePlan = BillingCatalogue['plans'][number]

export type CheckoutSelection = {
  plan: PaidPlanId | null
  period: BillingPeriod
  /** Branding removal added to the order. */
  branding: boolean
}

/** A change never clears the plan, so deep links stay meaningful across edits. */
export type CheckoutSelectionChange = Partial<{
  plan: PaidPlanId
  period: BillingPeriod
  branding: boolean
}>

const PLANS_PATH = '/admin/settings/billing'
const COMPARE_FEATURES_HREF = 'https://quackback.io/pricing'

const CYCLE_LABEL_IDS: Record<BillingPeriod, { id: string; defaultMessage: string }> = {
  monthly: { id: 'admin.settings.billing.period.monthly', defaultMessage: 'Monthly' },
  annual: { id: 'admin.settings.billing.checkout.cycle.yearly', defaultMessage: 'Yearly' },
}

/** The one payment hand-off label, shared by every checkout submit button. */
function continueToPayment(intl: IntlShape): string {
  return intl.formatMessage({
    id: 'admin.settings.billing.checkout.continueToPayment',
    defaultMessage: 'Continue to payment',
  })
}

/**
 * The plan configurator: billing cycle, plan, and add-ons on the left,
 * a live order summary on the right, then one hand-off to hosted checkout.
 * Selection lives in the URL so an upgrade prompt can deep-link with the plan
 * preselected and a refresh keeps the choice.
 */
export function CheckoutBuilder(props: {
  overview: BillingProjectionOverview
  catalogue: BillingCatalogue
  selection: CheckoutSelection
  onChange: (next: CheckoutSelectionChange) => void
}) {
  const intl = useOptionalIntl()
  const { overview, catalogue, selection } = props
  const paidPlans = catalogue.plans
    .filter((plan) => isPaidPlanId(plan.id))
    .sort((a, b) => a.rank - b.rank)
  const freePlan = catalogue.plans.find((plan) => plan.id === 'free') ?? null
  const selectedPlan = paidPlans.find((plan) => plan.id === selection.plan) ?? null
  const trialedPlanIds = catalogueTrialedPlanIds(catalogue)
  const trialDays = catalogueTrialDays(catalogue)
  const savingsReference =
    selectedPlan ?? paidPlans.find((plan) => plan.recommended) ?? paidPlans[0]
  const savings = annualSavingsLabel(savingsReference)
  const freeAction = freePlan ? billingPlanAction('free', overview, trialedPlanIds) : null
  const canPurchase = overview.canUpgrade || overview.canManageBilling
  const branding = catalogue.brandingRemoval ?? null
  const brandingInOrder = Boolean(
    branding && selection.branding && !overview.hideBranding && canPurchase
  )

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="space-y-8">
        <section className="space-y-3">
          <SectionTitle>
            {intl.formatMessage({
              id: 'admin.settings.billing.checkout.cycle.title',
              defaultMessage: 'Billing cycle',
            })}
          </SectionTitle>
          <CycleToggle
            intl={intl}
            value={selection.period}
            savingsLabel={savings}
            onChange={(period) => props.onChange({ period })}
          />
        </section>

        <section className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <SectionTitle>
              {intl.formatMessage({
                id: 'admin.settings.billing.plan.title',
                defaultMessage: 'Plan',
              })}
            </SectionTitle>
            <a
              href={PLANS_PATH}
              className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground hover:underline"
            >
              {intl.formatMessage({
                id: 'admin.settings.billing.compareAllPlans',
                defaultMessage: 'Compare all plans',
              })}
              <ArrowTopRightOnSquareIcon className="size-3.5" />
            </a>
          </div>
          <div
            role="radiogroup"
            aria-label={intl.formatMessage({
              id: 'admin.settings.billing.plan.title',
              defaultMessage: 'Plan',
            })}
            data-settings-card=""
            className="divide-y divide-border/50 overflow-hidden border-y border-t-transparent"
          >
            {freePlan && freeAction ? (
              <FreePlanRow intl={intl} plan={freePlan} action={freeAction} />
            ) : null}
            {paidPlans.map((plan) => (
              <PlanRow
                intl={intl}
                key={plan.id}
                plan={plan}
                period={selection.period}
                selected={plan.id === selection.plan}
                action={billingPlanAction(plan.id, overview, trialedPlanIds)}
                trialActive={overview.trialActive && overview.plan === plan.id}
                onSelect={() => props.onChange({ plan: plan.id as PaidPlanId })}
              />
            ))}
          </div>
        </section>

        {branding ? (
          <section className="space-y-3">
            <SectionTitle>
              {intl.formatMessage({
                id: 'admin.settings.billing.addOns.title',
                defaultMessage: 'Add-ons',
              })}
            </SectionTitle>
            <BrandingAddOnRow
              intl={intl}
              price={branding}
              period={selection.period}
              hideBranding={overview.hideBranding}
              canPurchase={canPurchase}
              checked={brandingInOrder}
              onCheckedChange={(next) => props.onChange({ branding: next })}
            />
          </section>
        ) : null}
      </div>

      <OrderSummary
        intl={intl}
        overview={overview}
        plan={selectedPlan}
        period={selection.period}
        branding={brandingInOrder && branding ? branding : null}
        trialDays={trialDays}
        currentPlanRank={catalogue.plans.find((plan) => plan.id === overview.plan)?.rank ?? 0}
        action={selectedPlan ? billingPlanAction(selectedPlan.id, overview, trialedPlanIds) : null}
      />
    </div>
  )
}

function SectionTitle(props: { children: React.ReactNode }) {
  return <h2 className="text-sm font-semibold">{props.children}</h2>
}

function CycleToggle(props: {
  intl: IntlShape
  value: BillingPeriod
  savingsLabel: string | null
  onChange: (next: BillingPeriod) => void
}) {
  const { intl } = props
  return (
    <div
      role="radiogroup"
      aria-label={intl.formatMessage({
        id: 'admin.settings.billing.checkout.cycle.title',
        defaultMessage: 'Billing cycle',
      })}
      className="inline-flex items-center rounded-lg border border-border/50 bg-muted/30 p-1"
    >
      {(['monthly', 'annual'] as const).map((option) => {
        const active = props.value === option
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => props.onChange(option)}
            className={cn(
              'inline-flex h-8 items-center gap-2 rounded-md px-3 text-[13px] font-medium transition-colors',
              active
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {intl.formatMessage(CYCLE_LABEL_IDS[option])}
            {option === 'annual' && props.savingsLabel ? (
              <Badge size="sm" variant={active ? 'default' : 'secondary'}>
                {props.savingsLabel}
              </Badge>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

function PlanRow(props: {
  intl: IntlShape
  plan: CataloguePlan
  period: BillingPeriod
  selected: boolean
  action: BillingPlanAction
  trialActive: boolean
  onSelect: () => void
}) {
  const { intl, plan, period } = props
  const monthlyCents =
    period === 'annual' ? Math.round(plan.priceYearlyCents / 12) : plan.priceMonthlyCents
  const unit = '/mo'
  const current = props.action.kind === 'current'
  return (
    <div
      role="radio"
      aria-checked={props.selected}
      tabIndex={0}
      onClick={props.onSelect}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          props.onSelect()
        }
      }}
      className={cn(
        'cursor-pointer px-5 py-4 outline-none transition-colors focus-visible:bg-muted/40',
        props.selected ? 'bg-primary/5 ring-1 ring-inset ring-primary/40' : 'hover:bg-muted/30'
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-sm font-semibold">{plan.name}</h3>
            {current ? (
              <Badge size="sm">
                {intl.formatMessage(
                  props.trialActive
                    ? {
                        id: 'admin.settings.billing.checkout.plan.currentTrial',
                        defaultMessage: 'Current · trial',
                      }
                    : {
                        id: 'admin.settings.billing.checkout.plan.current',
                        defaultMessage: 'Current',
                      }
                )}
              </Badge>
            ) : plan.recommended ? (
              <Badge size="sm" variant="secondary">
                {intl.formatMessage({
                  id: 'admin.settings.billing.recommended',
                  defaultMessage: 'Recommended',
                })}
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-[13px] text-muted-foreground">{plan.bestFor}</p>
          <a
            href={COMPARE_FEATURES_HREF}
            target="_blank"
            rel="noreferrer"
            className={`${INLINE_LINK} mt-1 inline-flex items-center gap-1 text-[13px]`}
            onClick={(event) => event.stopPropagation()}
          >
            {intl.formatMessage({
              id: 'admin.settings.billing.compareFeatures',
              defaultMessage: 'View & compare features',
            })}
            <NewTabHint />
            <ArrowTopRightOnSquareIcon className="size-3.5" />
          </a>
        </div>
        <p className="shrink-0 text-right">
          <span className="text-lg font-semibold tracking-tight tabular-nums">
            {formatUsd(monthlyCents, 0)}
          </span>
          <span className="block text-[12px] text-muted-foreground">
            {unit}
            {period === 'annual'
              ? intl.formatMessage({
                  id: 'admin.settings.billing.checkout.plan.billedYearly',
                  defaultMessage: ', billed yearly',
                })
              : ''}
          </span>
        </p>
      </div>
    </div>
  )
}

function FreePlanRow(props: { intl: IntlShape; plan: CataloguePlan; action: BillingPlanAction }) {
  const { intl } = props
  const [open, setOpen] = useState(false)
  const current = props.action.kind === 'current'
  return (
    <div className="flex items-start justify-between gap-4 px-5 py-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <h3 className="text-sm font-semibold">{props.plan.name}</h3>
          {current ? (
            <Badge size="sm">
              {intl.formatMessage({
                id: 'admin.settings.billing.checkout.plan.current',
                defaultMessage: 'Current',
              })}
            </Badge>
          ) : null}
        </div>
        <p className="mt-1 text-[13px] text-muted-foreground">{props.plan.bestFor}</p>
        <a
          href={COMPARE_FEATURES_HREF}
          target="_blank"
          rel="noreferrer"
          className={`${INLINE_LINK} mt-1 inline-flex items-center gap-1 text-[13px]`}
        >
          {intl.formatMessage({
            id: 'admin.settings.billing.compareFeatures',
            defaultMessage: 'View & compare features',
          })}
          <NewTabHint />
          <ArrowTopRightOnSquareIcon className="size-3.5" />
        </a>
        {props.action.kind === 'downgrade' ? (
          <div className="mt-3">
            <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
              {intl.formatMessage({
                id: 'admin.settings.billing.downgradeToFree',
                defaultMessage: 'Downgrade to Free',
              })}
            </Button>
            {open ? (
              <Suspense fallback={null}>
                <FreeDowngradeDialog open onOpenChange={setOpen} />
              </Suspense>
            ) : null}
          </div>
        ) : null}
      </div>
      <p className="shrink-0 text-right">
        <span className="text-lg font-semibold tracking-tight tabular-nums">$0</span>
        <span className="block text-[12px] text-muted-foreground">
          {intl.formatMessage({
            id: 'admin.settings.billing.checkout.freeForever',
            defaultMessage: 'forever',
          })}
        </span>
      </p>
    </div>
  )
}

type BrandingPrice = NonNullable<BillingCatalogue['brandingRemoval']>

function brandingCents(price: BrandingPrice, period: BillingPeriod): number {
  return period === 'annual' ? price.annualCents : price.monthlyCents
}

function BrandingAddOnRow(props: {
  intl: IntlShape
  price: BrandingPrice
  period: BillingPeriod
  hideBranding: boolean
  canPurchase: boolean
  checked: boolean
  onCheckedChange: (next: boolean) => void
}) {
  const { intl } = props
  const intervalLabel = props.period === 'annual' ? 'yr' : 'mo'
  const price = `${formatUsd(brandingCents(props.price, props.period), 0)}/${intervalLabel}`
  const selectable = !props.hideBranding && props.canPurchase
  // The box is a native <button> (see ui/checkbox): it gets no native label
  // re-dispatch, so the row owns the toggle via htmlFor — one path only, no
  // double-fire, real browsers and fireEvent alike.
  const boxId = useId()
  return (
    <div
      data-settings-card=""
      className={cn(
        'flex items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3',
        selectable && 'cursor-pointer',
        props.checked && 'bg-primary/5 ring-1 ring-inset ring-primary/40'
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        {selectable ? (
          <Checkbox
            id={boxId}
            className="mt-0.5"
            checked={props.checked}
            onCheckedChange={(value) => props.onCheckedChange(value === true)}
            aria-label={intl.formatMessage({
              id: 'admin.settings.billing.checkout.branding.addAriaLabel',
              defaultMessage: 'Add branding removal to the order',
            })}
          />
        ) : null}
        <div className="min-w-0">
          <label htmlFor={boxId} className="block cursor-pointer text-[13px] font-medium">
            {intl.formatMessage({
              id: 'admin.settings.billing.branding.removeTitle',
              defaultMessage: 'Remove Quackback branding',
            })}
          </label>
          <div className="text-[12px] text-muted-foreground">
            {intl.formatMessage(
              props.period === 'annual'
                ? {
                    id: 'admin.settings.billing.checkout.branding.descriptionYearly',
                    defaultMessage:
                      'Hide "Powered by Quackback" on the portal, widget, and emails. Billed with your plan on the same yearly cycle.',
                  }
                : {
                    id: 'admin.settings.billing.checkout.branding.descriptionMonthly',
                    defaultMessage:
                      'Hide "Powered by Quackback" on the portal, widget, and emails. Billed with your plan on the same monthly cycle.',
                  }
            )}
          </div>
        </div>
      </div>
      {props.hideBranding ? (
        <Badge size="sm" variant="secondary">
          {intl.formatMessage({
            id: 'admin.settings.billing.checkout.branding.included',
            defaultMessage: 'Included',
          })}
        </Badge>
      ) : (
        <span className="shrink-0 text-[13px] font-medium tabular-nums">{price}</span>
      )}
    </div>
  )
}

function OrderSummary(props: {
  intl: IntlShape
  overview: BillingProjectionOverview
  plan: CataloguePlan | null
  period: BillingPeriod
  branding: BrandingPrice | null
  trialDays: number
  currentPlanRank: number
  action: BillingPlanAction | null
}) {
  const { intl, overview, plan, period } = props
  const canAct = overview.canUpgrade || overview.canManageBilling
  const summary = plan ? checkoutSummary(plan, period) : null
  const intervalLabel = period === 'annual' ? 'year' : 'mo'
  const fromPaid = overview.plan !== 'free' && !overview.trialActive
  const movingDown = plan != null && fromPaid && plan.rank < props.currentPlanRank
  // A plan the workspace is already on (or none at all) is not charged, which
  // leaves branding removal as the only purchasable line.
  const planCharged = summary != null && props.action?.kind !== 'current'
  const brandingOnly = props.branding != null && !planCharged
  const addOnCents = props.branding ? brandingCents(props.branding, period) : 0
  const totalCents = (planCharged ? summary.totalCents : 0) + addOnCents
  const hasOrder = summary != null || props.branding != null
  const footNote = !canAct
    ? intl.formatMessage({
        id: 'admin.settings.billing.checkout.ownersOnly',
        defaultMessage: 'Only workspace owners can change the plan.',
      })
    : brandingOnly
      ? plan
        ? intl.formatMessage({
            id: 'admin.settings.billing.checkout.alreadyOnPlanAddOnOnly',
            defaultMessage:
              'You are already on this plan; only the add-on is charged, pro-rata on your current subscription.',
          })
        : intl.formatMessage({
            id: 'admin.settings.billing.checkout.brandingRenews',
            defaultMessage:
              'Payment is handled by Stripe. Branding removal renews on its own cycle until you cancel it.',
          })
      : props.action?.kind === 'current'
        ? intl.formatMessage({
            id: 'admin.settings.billing.checkout.alreadyOnPlan',
            defaultMessage: 'You are already on this plan.',
          })
        : overview.trialActive
          ? intl.formatMessage({
              id: 'admin.settings.billing.checkout.trialStartsToday',
              defaultMessage:
                'Payment is handled by Stripe. Billing starts today and your trial ends when it goes through.',
            })
          : movingDown
            ? intl.formatMessage({
                id: 'admin.settings.billing.checkout.movingDown',
                defaultMessage:
                  'Payment is handled by Stripe. Moving to a lower plan takes effect at the end of the current period.',
              })
            : fromPaid
              ? intl.formatMessage({
                  id: 'admin.settings.billing.checkout.movingUp',
                  defaultMessage:
                    'Payment is handled by Stripe. Moving up applies now, billed pro-rata.',
                })
              : intl.formatMessage({
                  id: 'admin.settings.billing.checkout.stripe',
                  defaultMessage: 'Payment is handled by Stripe.',
                })

  return (
    <aside className="lg:sticky lg:top-6">
      <div data-settings-card="" className="overflow-hidden rounded-xl border bg-card">
        <div className="border-b border-border/50 px-5 py-4">
          <h2 className="text-sm font-semibold">
            {intl.formatMessage({
              id: 'admin.settings.billing.checkout.summary.title',
              defaultMessage: 'Order summary',
            })}
          </h2>
        </div>
        {hasOrder ? (
          <div className="space-y-4 px-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">
                {plan
                  ? intl.formatMessage(
                      { id: 'admin.settings.billing.checkout.summary.planName', defaultMessage: '{plan} plan' },
                      { plan: plan.name }
                    )
                  : intl.formatMessage({
                      id: 'admin.settings.billing.checkout.summary.addOnsOnly',
                      defaultMessage: 'Add-ons only',
                    })}
              </span>
              <Badge size="sm" variant="secondary">
                {intl.formatMessage(CYCLE_LABEL_IDS[period])}
              </Badge>
            </div>
            <div className="space-y-2 text-[13px]">
              {plan && summary && planCharged ? (
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-muted-foreground">
                    {intl.formatMessage(
                      {
                        id: 'admin.settings.billing.checkout.summary.workspaceUnit',
                        defaultMessage: 'Workspace × {amount}/{interval}',
                      },
                      {
                        amount: formatUsd(summary.unitCents, 0),
                        interval: intervalLabel,
                      }
                    )}
                  </span>
                  <span className="tabular-nums">
                    {formatUsd(summary.totalCents, 0)}/{intervalLabel}
                  </span>
                </div>
              ) : null}
              {props.branding ? (
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-muted-foreground">
                    {intl.formatMessage({
                      id: 'admin.settings.billing.checkout.summary.removeBranding',
                      defaultMessage: 'Remove branding',
                    })}
                  </span>
                  <span className="tabular-nums">
                    {formatUsd(addOnCents, 0)}/{intervalLabel}
                  </span>
                </div>
              ) : null}
            </div>
            <div className="flex items-baseline justify-between gap-3 border-t border-border/50 pt-3">
              <span className="text-sm font-medium">
                {intl.formatMessage({
                  id: 'admin.settings.billing.checkout.summary.total',
                  defaultMessage: 'Total',
                })}
              </span>
              <span className="text-lg font-semibold tracking-tight tabular-nums">
                {formatUsd(totalCents, 0)}/{intervalLabel}
              </span>
            </div>
            {period === 'annual' ? (
              <div className="flex items-baseline justify-between gap-3 text-[12px] text-muted-foreground">
                <span>
                  {intl.formatMessage({
                    id: 'admin.settings.billing.checkout.summary.monthlyEquivalent',
                    defaultMessage: 'Monthly equivalent',
                  })}
                </span>
                <span className="tabular-nums">
                  {formatUsd(Math.round(totalCents / 12), 0)}
                  {intl.formatMessage({
                    id: 'admin.settings.billing.checkout.summary.perMonth',
                    defaultMessage: '/mo',
                  })}
                </span>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="px-5 py-4 text-[13px] text-muted-foreground">
            {intl.formatMessage({
              id: 'admin.settings.billing.checkout.summary.pickPlan',
              defaultMessage: 'Pick a plan to see your total.',
            })}
          </p>
        )}
        <div className="space-y-3 border-t border-border/50 px-5 py-4">
          <SummaryAction
            intl={intl}
            plan={plan}
            period={period}
            branding={props.branding != null}
            brandingOnly={brandingOnly}
            action={props.action}
            canAct={canAct}
            trialDays={props.trialDays}
          />
          <p className="text-[12px] leading-snug text-muted-foreground">{footNote}</p>
        </div>
      </div>
    </aside>
  )
}

function SummaryAction(props: {
  intl: IntlShape
  plan: CataloguePlan | null
  period: BillingPeriod
  branding: boolean
  brandingOnly: boolean
  action: BillingPlanAction | null
  canAct: boolean
  trialDays: number
}) {
  const { intl, plan, action } = props
  if (props.brandingOnly && props.canAct) {
    return (
      <form method="post" action="/api/billing/session">
        <input type="hidden" name="action" value="branding" />
        <input type="hidden" name="billingPeriod" value={props.period} />
        <Button type="submit" className="w-full">
          {continueToPayment(intl)}
        </Button>
      </form>
    )
  }
  if (!plan || !action || !isPaidPlanId(plan.id)) {
    return (
      <Button type="button" className="w-full" disabled>
        {continueToPayment(intl)}
      </Button>
    )
  }
  if (action.kind === 'current') {
    return (
      <Button type="button" className="w-full" variant="outline" disabled>
        {intl.formatMessage({
          id: 'admin.settings.billing.currentPlan',
          defaultMessage: 'Current plan',
        })}
      </Button>
    )
  }
  if (action.kind === 'downgrade') {
    return (
      <PaidDowngradeAction
        intl={intl}
        planName={plan.name}
        planId={action.planId}
        period={props.period}
        branding={props.branding}
      />
    )
  }
  if (!props.canAct || action.kind === 'unavailable') {
    return (
      <Button type="button" className="w-full" disabled>
        {continueToPayment(intl)}
      </Button>
    )
  }
  return (
    <div className="space-y-2">
      <form method="post" action="/api/billing/session">
        <input type="hidden" name="action" value="checkout" />
        <input type="hidden" name="planId" value={plan.id} />
        <input type="hidden" name="billingPeriod" value={props.period} />
        <input type="hidden" name="quantity" value="1" />
        {props.branding ? <input type="hidden" name="brandingRemoval" value="true" /> : null}
        <Button type="submit" className="w-full">
          {continueToPayment(intl)}
        </Button>
      </form>
      {action.kind === 'trial' ? (
        <TrialInstead
          intl={intl}
          planId={action.planId}
          planName={plan.name}
          trialDays={props.trialDays}
        />
      ) : null}
    </div>
  )
}

function PaidDowngradeAction(props: {
  intl: IntlShape
  planName: string
  planId: string
  period: BillingPeriod
  branding: boolean
}) {
  const { intl } = props
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" className="w-full" variant="outline" onClick={() => setOpen(true)}>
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
            checkout={{
              period: props.period,
              branding: props.branding,
            }}
          />
        </Suspense>
      ) : null}
    </>
  )
}

function TrialInstead(props: {
  intl: IntlShape
  planId: PaidPlanId
  planName: string
  trialDays: number
}) {
  const { intl } = props
  const [open, setOpen] = useState(false)
  const formId = `checkout-trial-${props.planId}`
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="w-full"
        onClick={() => setOpen(true)}
      >
        {intl.formatMessage(
          {
            id: 'admin.settings.billing.checkout.trial.orTry',
            defaultMessage: 'Or try {plan} free for {days} days',
          },
          { plan: props.planName, days: props.trialDays }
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
          const form = document.getElementById(formId) as HTMLFormElement | null
          form?.requestSubmit()
        }}
      />
      <form id={formId} method="post" action="/api/billing/trial" className="hidden">
        <input type="hidden" name="planId" value={props.planId} />
      </form>
    </>
  )
}
