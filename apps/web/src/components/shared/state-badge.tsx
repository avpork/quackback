import { FormattedMessage } from 'react-intl'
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
 * Rendered through `<FormattedMessage>` rather than `useIntl()` deliberately.
 * `useIntl` THROWS without an `<IntlProvider>` ancestor (react-intl 12:
 * `invariantIntlContext`), and this badge is rendered by component tests that
 * mount no provider; `FormattedMessage` falls back to `defaultMessage`, so the
 * same code is correct in a test and in the app.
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
  const { labelId, label, variant } = STATES[state]
  return (
    <Badge variant={variant} size="sm">
      <FormattedMessage id={labelId} defaultMessage={label} />
    </Badge>
  )
}
