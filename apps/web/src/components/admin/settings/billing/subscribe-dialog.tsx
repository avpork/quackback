import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { formatUsd } from '@/lib/shared/format-usd'
import { annualSavingsLabel } from '@/lib/shared/billing/checkout-path'
import { cn } from '@/lib/shared/utils'
import type { BillingCatalogue } from '@/lib/server/control-plane/client'

export function SubscribeDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  plan: BillingCatalogue['plans'][number]
  endsTrial: boolean
  period: 'monthly' | 'annual'
}) {
  const intl = useOptionalIntl()
  const [period, setPeriod] = useState<'monthly' | 'annual'>(props.period)
  const isAnnual = period === 'annual'
  const unitCents = isAnnual ? props.plan.priceYearlyCents : props.plan.priceMonthlyCents
  const monthlyCents = isAnnual
    ? Math.round(props.plan.priceYearlyCents / 12)
    : props.plan.priceMonthlyCents
  const savingsLabel = annualSavingsLabel(props.plan)

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {intl.formatMessage(
              {
                id: 'admin.settings.billing.subscribe.title',
                defaultMessage: 'Subscribe to {plan}',
              },
              { plan: props.plan.name }
            )}
          </DialogTitle>
          <DialogDescription>
            {`${formatUsd(monthlyCents, 0)}/${isAnnual ? 'mo billed yearly' : 'mo'}.`}
          </DialogDescription>
        </DialogHeader>

        <div
          role="radiogroup"
          aria-label={intl.formatMessage({
            id: 'admin.settings.billing.subscribe.billingPeriod',
            defaultMessage: 'Billing period',
          })}
          className="inline-flex items-center rounded-full border border-border/50 bg-muted/30 p-0.5"
        >
          {(['annual', 'monthly'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={period === option}
              onClick={() => setPeriod(option)}
              className={cn(
                'inline-flex h-8 items-center rounded-full px-3 text-[13px] font-medium',
                period === option
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {option === 'annual'
                ? intl.formatMessage({
                    id: 'admin.settings.billing.subscribe.annual',
                    defaultMessage: 'Annual',
                  })
                : intl.formatMessage({
                    id: 'admin.settings.billing.subscribe.monthly',
                    defaultMessage: 'Monthly',
                  })}
              {option === 'annual' && savingsLabel ? (
                <span className="ms-1.5 text-[11px] font-semibold text-primary">
                  {savingsLabel}
                </span>
              ) : null}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 rounded-[10px] border border-border/50 bg-muted/30 px-4 py-3">
          <div className="flex items-baseline justify-between gap-3 text-[13px] font-medium">
            <span>
              {intl.formatMessage({
                id: 'admin.settings.billing.subscribe.dueToday',
                defaultMessage: 'Due today',
              })}
            </span>
            <span className="tabular-nums">{formatUsd(unitCents, 2)}</span>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => props.onOpenChange(false)}>
            {intl.formatMessage({ id: 'common.cancel', defaultMessage: 'Cancel' })}
          </Button>
          <form method="post" action="/api/billing/session">
            <input type="hidden" name="action" value="checkout" />
            <input type="hidden" name="planId" value={props.plan.id} />
            <input type="hidden" name="billingPeriod" value={period} />
            <input type="hidden" name="quantity" value="1" />
            <Button type="submit">
              {intl.formatMessage({
                id: 'admin.settings.billing.subscribe.continueToCheckout',
                defaultMessage: 'Continue to checkout',
              })}
            </Button>
          </form>
        </DialogFooter>
        <p className="text-[12px] text-muted-foreground">
          {props.endsTrial
            ? intl.formatMessage({
                id: 'admin.settings.billing.subscribe.stripeEndsTrial',
                defaultMessage:
                  'Payment is handled by Stripe. Billing starts today and your trial ends when it goes through.',
              })
            : intl.formatMessage({
                id: 'admin.settings.billing.subscribe.stripe',
                defaultMessage: 'Payment is handled by Stripe.',
              })}
        </p>
      </DialogContent>
    </Dialog>
  )
}
