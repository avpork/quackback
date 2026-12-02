import { useSessionContext, useWorkspaceSettings } from '@/lib/client/hooks/use-root-context'
import { realEmail } from '@/lib/shared/anonymous-email'
import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { DomainAccessPicker } from '@/components/domain-access-picker'
import { PortalIntlProvider } from '@/components/portal-intl-provider'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { DEFAULT_LOCALE } from '@/lib/shared/i18n'
import {
  ACCESS_DOMAINS,
  domainAccessLevels,
  scopesFromDomainLevels,
  type DomainAccessLevels,
} from '@/lib/shared/api-key-scopes'
import { consentQueryFields, consentQueryFromSearch } from '@/lib/shared/oauth-consent-query'
import {
  clientRequestedFromConsentSearch,
  consentGrantScope,
  consentPreset,
  consentPresetLevels,
  defaultSelectedScopes,
  type ConsentPreset,
} from '@/lib/shared/mcp-consent-scopes'
import { cn } from '@/lib/shared/utils'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import type { IntlShape } from 'react-intl'
import { BadgeCheck, ChevronRight, ExternalLink, Globe, ShieldCheck } from 'lucide-react'

export const Route = createFileRoute('/oauth/consent')({
  // Kept as the router parsed it: the signed query is read from it whole
  // (consentQueryFromSearch), never from fields the router may have retyped.
  validateSearch: (search: Record<string, unknown>) => search,
  component: ConsentRoute,
})

function ConsentRoute() {
  // This standalone route uses English copy and sits outside the portal/admin providers.
  return (
    <PortalIntlProvider locale={DEFAULT_LOCALE}>
      <ConsentPage />
    </PortalIntlProvider>
  )
}

type ConsentRedirectTarget =
  { kind: 'web'; host: string } | { kind: 'device' } | { kind: 'app'; scheme: string }

/** What the server can vouch for about the client (see consent-client-identity.ts). */
type ClientIdentity =
  | { verified: true; host: string; redirect: ConsentRedirectTarget | null }
  | { verified: false; redirect: ConsentRedirectTarget | null }

interface OAuthClientInfo {
  client_name?: string
  client_uri?: string
  logo_uri?: string
  policy_uri?: string
  tos_uri?: string
  client_identity?: ClientIdentity
}

/** Where the authorization code goes, in words. */
function redirectTargetText(intl: IntlShape, target: ConsentRedirectTarget): string {
  if (target.kind === 'web') {
    return intl.formatMessage(
      { id: 'portal.consent.redirect.web', defaultMessage: 'Sends you back to {host}' },
      { host: target.host }
    )
  }
  if (target.kind === 'device') {
    return intl.formatMessage({
      id: 'portal.consent.redirect.device',
      defaultMessage: 'Sends you back to an app on this device',
    })
  }
  return intl.formatMessage(
    {
      id: 'portal.consent.redirect.app',
      defaultMessage: 'Sends you back to the {scheme} app on this device',
    },
    { scheme: target.scheme }
  )
}

function isSafeUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function useClientInfo(clientId: string, redirectUri: string | undefined) {
  const [client, setClient] = useState<OAuthClientInfo | null>(null)

  useEffect(() => {
    const query = new URLSearchParams({ client_id: clientId })
    if (redirectUri) query.set('redirect_uri', redirectUri)
    fetch(`/api/auth/oauth2/public-client?${query}`, {
      credentials: 'include',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setClient(data ?? {}))
      .catch(() => setClient({}))
  }, [clientId, redirectUri])

  return client
}

function joinWords(intl: IntlShape, words: string[]): string {
  if (words.length <= 1) return words.join('')
  return intl.formatMessage(
    { id: 'portal.consent.joinWords', defaultMessage: '{head} and {last}' },
    { head: words.slice(0, -1).join(', '), last: words[words.length - 1] }
  )
}

/** One sentence saying what the current selection lets the client do. */
function accessSummary(
  intl: IntlShape,
  clientName: string,
  preset: ConsentPreset,
  levels: DomainAccessLevels
): string {
  if (preset === 'full') {
    return intl.formatMessage(
      {
        id: 'portal.consent.summary.full',
        defaultMessage:
          '{client} can read and make changes across your workspace, including settings, up to what your role allows.',
      },
      { client: clientName }
    )
  }
  if (preset === 'read') {
    return intl.formatMessage(
      {
        id: 'portal.consent.summary.read',
        defaultMessage:
          '{client} can search and read. It cannot post, reply, publish or change settings.',
      },
      { client: clientName }
    )
  }
  const writes = ACCESS_DOMAINS.filter((d) => ['read_write', 'write'].includes(levels[d.domain]))
  const reads = ACCESS_DOMAINS.filter((d) => levels[d.domain] === 'read')
  if (writes.length + reads.length === 0) {
    return intl.formatMessage({
      id: 'portal.consent.summary.none',
      defaultMessage: 'Select at least one area to continue.',
    })
  }
  const parts: string[] = []
  if (writes.length > 0) {
    parts.push(
      intl.formatMessage(
        { id: 'portal.consent.summary.writes', defaultMessage: '{client} can change {areas}.' },
        {
          client: clientName,
          areas: joinWords(
            intl,
            writes.map((d) => d.label)
          ),
        }
      )
    )
  }
  if (reads.length > 0) {
    const areas = joinWords(
      intl,
      reads.map((d) => d.label)
    )
    parts.push(
      writes.length > 0
        ? intl.formatMessage(
            { id: 'portal.consent.summary.readsOnly', defaultMessage: 'It can only read {areas}.' },
            { areas }
          )
        : intl.formatMessage(
            {
              id: 'portal.consent.summary.reads',
              defaultMessage: '{client} can only read {areas}.',
            },
            { client: clientName, areas }
          )
    )
  }
  return parts.join(' ')
}

function AccessChoice({
  value,
  selected,
  title,
  description,
  recommended,
  disabled,
  onSelect,
}: {
  value: ConsentPreset
  selected: boolean
  title: string
  description: string
  recommended?: boolean
  disabled?: boolean
  onSelect: () => void
}) {
  const intl = useOptionalIntl()
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 transition-colors',
        'has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring',
        selected ? 'border-primary bg-primary/10' : 'border-border/60 hover:border-border',
        disabled && 'cursor-not-allowed opacity-60'
      )}
    >
      <input
        type="radio"
        name="access-level"
        value={value}
        checked={selected}
        disabled={disabled}
        onChange={onSelect}
        className="mt-0.5 size-4 shrink-0 appearance-none rounded-full border border-muted-foreground/60 bg-transparent outline-none checked:border-[5px] checked:border-foreground"
      />
      <span className="min-w-0">
        <span className="flex items-center gap-2 text-sm font-medium">
          {title}
          {recommended && (
            <span className="text-[11px] font-medium text-muted-foreground">
              {intl.formatMessage({
                id: 'portal.consent.recommended',
                defaultMessage: 'Recommended',
              })}
            </span>
          )}
        </span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </span>
    </label>
  )
}

function ConsentPage() {
  const intl = useOptionalIntl()
  // Posted back unchanged on submit: Better Auth checks its signature.
  const oauthQuery = consentQueryFromSearch(Route.useSearch())
  const search = consentQueryFields(oauthQuery)
  const session = useSessionContext()
  const settings = useWorkspaceSettings()
  // An anonymous session's address is synthetic, never a person's.
  const signedInAs = realEmail(session?.user?.email)
  const workspaceName = settings?.name ?? null
  const client = useClientInfo(search.clientId, search.redirectUri)
  const clientRequested = clientRequestedFromConsentSearch({
    requested: search.requested,
    scope: search.scope,
  })
  const defaults = defaultSelectedScopes(clientRequested)
  const [levels, setLevels] = useState(() => domainAccessLevels(defaults))
  // A narrower prefill (a step-up) opens the detail so the person sees what is being asked.
  const [showDetail, setShowDetail] = useState(
    () => consentPreset(domainAccessLevels(defaults)) === 'custom'
  )
  const [offlineAccess, setOfflineAccess] = useState(() => defaults.includes('offline_access'))
  const [submitting, setSubmitting] = useState<'accept' | 'deny' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const clientName =
    client?.client_name ||
    intl.formatMessage({ id: 'portal.consent.unnamedClient', defaultMessage: 'An application' })
  // A self-registered client's link is never shown: it chose it freely, so it
  // could point at anyone. No client's logo is shown: loading it from the
  // client's host would tell that host who is consenting and when, and the
  // draft requires a displayed logo to be prefetched and served from a trusted
  // host (CIMD §10.9).
  const identity = client?.client_identity
  const verifiedHost = identity?.verified ? identity.host : null
  const redirectTarget = identity?.redirect ?? null
  // The server keeps a CIMD client's `client_uri` only on its verified host.
  const verifiedLink =
    verifiedHost && client?.client_uri && isSafeUrl(client.client_uri) ? client.client_uri : null
  // CIMD cannot stop a program on this device from claiming a client whose
  // document lists loopback redirects, so say so plainly.
  const codeStaysOnDevice = redirectTarget?.kind === 'device' || redirectTarget?.kind === 'app'

  const preset = consentPreset(levels)
  const capabilityScopes = scopesFromDomainLevels(levels)
  const canAuthorize = capabilityScopes.length > 0

  async function handleConsent(accept: boolean) {
    setSubmitting(accept ? 'accept' : 'deny')
    setError(null)
    try {
      const response = await fetch('/api/auth/oauth2/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          accept,
          scope: accept
            ? consentGrantScope(
                offlineAccess ? [...capabilityScopes, 'offline_access'] : capabilityScopes
              )
            : search.scope,
          oauth_query: oauthQuery,
        }),
      })

      if (response.redirected) {
        window.location.href = response.url
        return
      }

      const data = await response.json()
      const redirectTo = data.url ?? data.uri ?? data.redirectUrl
      if (redirectTo) {
        window.location.href = redirectTo
      }
    } catch {
      setSubmitting(null)
      setError(
        intl.formatMessage({
          id: 'portal.auth.error.generic',
          defaultMessage: 'Something went wrong. Please try again.',
        })
      )
    }
  }

  if (client === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="w-full max-w-sm space-y-8">
          <div className="flex flex-col items-center gap-3">
            <div className="h-11 w-11 rounded-full bg-muted animate-pulse" />
            <div className="h-5 w-52 rounded-md bg-muted animate-pulse" />
            <div className="h-4 w-40 rounded-md bg-muted animate-pulse" />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md space-y-8">
        <div className="flex flex-col items-center text-center gap-1.5">
          <div className="mb-1 flex h-11 w-11 items-center justify-center rounded-full border border-border/50 bg-muted/50">
            <Globe className="h-5 w-5 text-muted-foreground" />
          </div>

          <h1 className="text-xl font-semibold">{clientName}</h1>

          {verifiedHost ? (
            <p className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <BadgeCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {intl.formatMessage({
                id: 'portal.consent.verified',
                defaultMessage: 'Verified:',
              })}{' '}
              {verifiedLink ? (
                <a
                  href={verifiedLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                >
                  {verifiedHost}
                  <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              ) : (
                verifiedHost
              )}
            </p>
          ) : (
            <p className="rounded-full border border-border/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {intl.formatMessage({
                id: 'portal.consent.unverifiedApp',
                defaultMessage: 'Unverified app',
              })}
            </p>
          )}

          <p className="text-sm text-muted-foreground">
            {intl.formatMessage(
              {
                id: 'portal.consent.wantsToAccess',
                defaultMessage: 'wants to access {target}',
              },
              {
                target:
                  workspaceName ??
                  intl.formatMessage({
                    id: 'portal.consent.yourAccount',
                    defaultMessage: 'your account',
                  }),
              }
            )}
          </p>

          {(!verifiedHost || redirectTarget) && (
            <p className="text-xs text-muted-foreground/70">
              {!verifiedHost && (
                <>
                  {intl.formatMessage({
                    id: 'portal.consent.selfNamed',
                    defaultMessage: 'This app chose its own name, so it may not be who it says.',
                  })}
                </>
              )}
              {redirectTarget && <>{redirectTargetText(intl, redirectTarget)}.</>}
            </p>
          )}

          {codeStaysOnDevice && (
            <p className="text-xs text-muted-foreground/70">
              {intl.formatMessage({
                id: 'portal.consent.deviceWarning',
                defaultMessage:
                  'Only continue if you started this from an app on this device yourself.',
              })}
            </p>
          )}
        </div>

        <div className="space-y-3">
          <div
            role="radiogroup"
            aria-label={intl.formatMessage({
              id: 'portal.consent.accessLevel',
              defaultMessage: 'Access level',
            })}
            className="space-y-2"
          >
            <AccessChoice
              value="full"
              selected={preset === 'full'}
              title={intl.formatMessage({
                id: 'portal.consent.full.title',
                defaultMessage: 'Full access',
              })}
              description={intl.formatMessage({
                id: 'portal.consent.full.description',
                defaultMessage: 'Read and make changes, up to what your role allows',
              })}
              recommended
              disabled={submitting !== null}
              onSelect={() => setLevels(consentPresetLevels('full'))}
            />
            <AccessChoice
              value="read"
              selected={preset === 'read'}
              title={intl.formatMessage({
                id: 'portal.consent.read.title',
                defaultMessage: 'Read only',
              })}
              description={intl.formatMessage({
                id: 'portal.consent.read.description',
                defaultMessage: 'Search and look things up. No changes.',
              })}
              disabled={submitting !== null}
              onSelect={() => setLevels(consentPresetLevels('read'))}
            />
            {preset === 'custom' && (
              <AccessChoice
                value="custom"
                selected
                title={intl.formatMessage({
                  id: 'portal.consent.custom.title',
                  defaultMessage: 'Custom',
                })}
                description={intl.formatMessage({
                  id: 'portal.consent.custom.description',
                  defaultMessage: 'Your own selection below',
                })}
                disabled={submitting !== null}
                onSelect={() => {}}
              />
            )}
          </div>

          <button
            type="button"
            aria-expanded={showDetail}
            aria-controls="consent-access-detail"
            onClick={() => setShowDetail((open) => !open)}
            className="inline-flex items-center gap-1.5 rounded-sm px-1 py-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <ChevronRight
              className={cn('h-3.5 w-3.5 transition-transform', showDetail && 'rotate-90')}
              aria-hidden
            />
            {intl.formatMessage(
              {
                id: 'portal.consent.chooseAccess',
                defaultMessage: 'Choose what {client} can access',
              },
              { client: clientName }
            )}
          </button>

          {showDetail && (
            <div
              id="consent-access-detail"
              className="rounded-xl border border-border/50 bg-card overflow-hidden"
            >
              <DomainAccessPicker
                levels={levels}
                onChange={setLevels}
                disabled={submitting !== null}
                flagHighImpact
              />
              <div className="flex items-center justify-between px-4 py-3 border-t border-border/30">
                <div className="min-w-0 pr-4">
                  <p className="text-sm font-medium">
                    {intl.formatMessage({
                      id: 'portal.consent.stayTitle',
                      defaultMessage: 'Stay signed in',
                    })}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {intl.formatMessage(
                      {
                        id: 'portal.consent.stayHint',
                        defaultMessage: 'Let {client} refresh access without asking again',
                      },
                      { client: clientName }
                    )}
                  </p>
                </div>
                <Switch
                  checked={offlineAccess}
                  onCheckedChange={setOfflineAccess}
                  disabled={submitting !== null}
                  aria-label={intl.formatMessage({
                    id: 'portal.consent.stayTitle',
                    defaultMessage: 'Stay signed in',
                  })}
                />
              </div>
            </div>
          )}

          <p className="text-xs text-muted-foreground px-1" aria-live="polite">
            {accessSummary(intl, clientName, preset, levels)}
          </p>
        </div>

        <div className="space-y-4">
          {error && (
            <div className="rounded-md bg-destructive/10 p-3 text-center text-sm text-destructive">
              {error}
            </div>
          )}

          <div className="flex gap-3">
            <Button
              variant="outline"
              size="lg"
              className="flex-1"
              disabled={submitting !== null}
              onClick={() => handleConsent(false)}
            >
              {submitting === 'deny'
                ? intl.formatMessage({
                    id: 'portal.consent.denying',
                    defaultMessage: 'Denying...',
                  })
                : intl.formatMessage({ id: 'portal.consent.deny', defaultMessage: 'Deny' })}
            </Button>
            <Button
              size="lg"
              className="flex-1"
              disabled={submitting !== null || !canAuthorize}
              onClick={() => handleConsent(true)}
            >
              {submitting === 'accept'
                ? intl.formatMessage({
                    id: 'portal.consent.authorizing',
                    defaultMessage: 'Authorizing...',
                  })
                : intl.formatMessage({
                    id: 'portal.consent.authorize',
                    defaultMessage: 'Authorize',
                  })}
            </Button>
          </div>

          <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground/60">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <p>
              {signedInAs
                ? intl.formatMessage(
                    { id: 'portal.consent.signedInAs', defaultMessage: 'Signed in as {email}.' },
                    { email: signedInAs }
                  ) + ' '
                : ''}
              {intl.formatMessage({
                id: 'portal.consent.revoke',
                defaultMessage: 'Revoke any time in account settings',
              })}
            </p>
          </div>

          {(() => {
            const hasTos = !!client.tos_uri && isSafeUrl(client.tos_uri)
            const hasPolicy = !!client.policy_uri && isSafeUrl(client.policy_uri)
            if (!hasTos && !hasPolicy) return null
            return (
              <p className="text-center text-xs text-muted-foreground/60">
                {intl.formatMessage({
                  id: 'portal.consent.agreePrefix',
                  defaultMessage: 'By authorizing, you agree to',
                })}{' '}
                {hasTos && (
                  <a
                    href={client.tos_uri!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-muted-foreground transition-colors"
                  >
                    {intl.formatMessage({
                      id: 'portal.consent.termsOfService',
                      defaultMessage: 'Terms of Service',
                    })}
                  </a>
                )}
                {hasTos &&
                  hasPolicy &&
                  intl.formatMessage({ id: 'portal.consent.and', defaultMessage: 'and' })}{' '}
                {hasPolicy && (
                  <a
                    href={client.policy_uri!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-muted-foreground transition-colors"
                  >
                    {intl.formatMessage({
                      id: 'portal.consent.privacyPolicy',
                      defaultMessage: 'Privacy Policy',
                    })}
                  </a>
                )}
                .
              </p>
            )
          })()}
        </div>
      </div>
    </div>
  )
}
