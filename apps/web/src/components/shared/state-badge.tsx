import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { Badge } from '@/components/ui/badge'

export type BadgeState =
  | 'on'
  | 'off'
  | 'paused'
  | 'connected'
  | 'verified'
  | 'setting-up'
  | 'pending'
  | 'attention'
  | 'error'

/**
 * The state vocabulary. `labelId` names the catalog key and `label` repeats its
 * English, which is this repo's convention: an English page renders from the code
 * (no catalog is seeded for `en`) and the default-messages gate compares the two
 * word for word. The `*Id` + English sibling pair is also what that gate looks
 * for, so it verifies these nine strings like any other.
 *
 * Formatted through `useOptionalIntl`, NOT `useIntl` and NOT `<FormattedMessage>`.
 * Both of those throw without an `<IntlProvider>` ancestor — `FormattedMessage`
 * calls `useIntl` internally, which this file's tests proved by failing with
 * "Could not find required `intl` object" — and this badge is rendered by tests
 * that mount no provider. `useOptionalIntl` falls back to an intl that formats
 * each default message, so the same code is correct in a test and in the app.
 */
const STATES: Record<
  BadgeState,
  {
    labelId: string
    label: string
    variant: 'secondary' | 'success' | 'warning' | 'destructive'
  }
> = {
  on: { labelId: 'shared.state.on', label: 'On', variant: 'secondary' },
  off: { labelId: 'shared.state.off', label: 'Off', variant: 'secondary' },
  paused: { labelId: 'shared.state.paused', label: 'Paused', variant: 'secondary' },
  connected: { labelId: 'shared.state.connected', label: 'Connected', variant: 'success' },
  verified: { labelId: 'shared.state.verified', label: 'Verified', variant: 'success' },
  'setting-up': {
    labelId: 'shared.state.settingUp',
    label: 'Setting up',
    variant: 'secondary',
  },
  pending: { labelId: 'shared.state.pending', label: 'Pending', variant: 'secondary' },
  attention: {
    labelId: 'shared.state.attention',
    label: 'Needs attention',
    variant: 'warning',
  },
  error: { labelId: 'shared.state.error', label: 'Error', variant: 'destructive' },
}

/**
 * The one state vocabulary. Render it only for a non-default state; a normal
 * state shows no badge.
 */
export function StateBadge({ state }: { state: BadgeState }) {
  const intl = useOptionalIntl()
  const { labelId, label, variant } = STATES[state]
  return (
    <Badge variant={variant} size="sm">
      {intl.formatMessage({ id: labelId, defaultMessage: label })}
    </Badge>
  )
}
