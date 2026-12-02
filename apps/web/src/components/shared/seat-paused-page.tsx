import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { FriendlyShell } from './error-page'

/**
 * A team member whose seat is paused: the plan includes fewer team seats than
 * the workspace has members. Only the admin is closed to them, so the way out
 * is the public site or signing out (to sign in as someone else).
 */
export default function SeatPausedPage({ fullPage = true }: { fullPage?: boolean }) {
  const [signingOut, setSigningOut] = useState(false)
  // Optional intl: the error boundary renders this page above every provider too.
  const intl = useOptionalIntl()
  const handleSignOut = async () => {
    setSigningOut(true)
    try {
      const { signOut } = await import('@/lib/client/auth-client')
      await signOut()
    } finally {
      window.location.href = '/'
    }
  }

  return (
    <FriendlyShell fullPage={fullPage}>
      <h1 className="text-2xl font-semibold tracking-tight">
        {intl.formatMessage({
          id: 'common.seatPaused.title',
          defaultMessage: 'Your admin access is paused',
        })}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {intl.formatMessage({
          id: 'common.seatPaused.description',
          defaultMessage:
            "This workspace's plan includes fewer team members than it has. Someone who manages billing can give you access again or upgrade.",
        })}
      </p>
      <div className="mt-6 flex items-center justify-center gap-3">
        <Button onClick={handleSignOut} disabled={signingOut}>
          {intl.formatMessage({ id: 'portal.header.auth.signOut', defaultMessage: 'Sign out' })}
        </Button>
        <Button variant="outline" asChild>
          <a href="/">
            {intl.formatMessage({
              id: 'common.seatPaused.viewPublicSite',
              defaultMessage: 'View public site',
            })}
          </a>
        </Button>
      </div>
    </FriendlyShell>
  )
}
