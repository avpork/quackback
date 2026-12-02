/**
 * A notice on the email settings while the email provider has paused this
 * workspace's sending: why, who can lift it, and what still works (sign-in and
 * security email never sends under the workspace's own reputation). Nothing at
 * all while mail sends.
 */
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

export function SendingPausedNotice({
  paused,
  ownServer = false,
}: {
  paused: { cause: string | null } | null
  /** One workspace on its own server, whose administrator holds the provider account. */
  ownServer?: boolean
}) {
  const intl = useOptionalIntl()
  if (!paused) return null
  return (
    <Alert>
      <ExclamationTriangleIcon />
      <AlertDescription>
        {intl.formatMessage({
          id: 'admin.channels.sendingPaused',
          defaultMessage:
            'Sending is paused by the email provider because of bounces or complaints.',
        })}
        {paused.cause ? ` ${paused.cause}` : null}{' '}
        {ownServer
          ? intl.formatMessage({
              id: 'admin.channels.sendingPausedOwnServer',
              defaultMessage: 'Your administrator can resume it with the provider.',
            })
          : intl.formatMessage({
              id: 'admin.channels.sendingPausedContactSupport',
              defaultMessage: 'Contact support to resume.',
            })}{' '}
        {intl.formatMessage({
          id: 'admin.channels.sendingPausedSignIn',
          defaultMessage: 'Sign-in email is not affected.',
        })}
      </AlertDescription>
    </Alert>
  )
}
