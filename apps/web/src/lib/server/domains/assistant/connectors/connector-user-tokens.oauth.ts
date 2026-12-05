/**
 * OAuth for ONE PERSON's authorization of a connector.
 *
 * The mirror of `oauth-provider.ts`, which holds the connector's own workspace-level grant. The
 * difference is only WHERE the tokens live and WHICH row they are written back to: the
 * workspace grant covers everyone, and this one covers the person named in the composite key.
 *
 * WHY A SECOND PROVIDER RATHER THAN A PARAMETER. Both providers must implement the SDK's
 * `OAuthClientProvider`, and every method of it is about the same thing — "read and write my
 * tokens". Threading an optional principal through the workspace provider would leave every
 * method with two destinations and one of them unreachable, so the two live apart and each has
 * exactly one place to persist to.
 *
 * A failed refresh marks the PERSON's authorization as needing attention. It deliberately does
 * NOT touch the connector's status: one trader's expired token says nothing about the server's
 * health, and flipping the connector to `error` on one person's behalf would take the connector
 * away from everybody.
 */
import { auth, type OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js'
import type {
  OAuthClientInformationMixed,
  OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js'
import type { ConnectorId, PrincipalId } from '@quackback/ids'
import { createHash, randomBytes } from 'node:crypto'
import { signOAuthState, verifyOAuthState } from '@/lib/server/auth/oauth-state'
import { buildCallbackUri } from '@/lib/server/integrations/oauth'
import { safePinnedFetch } from '@/lib/server/content/ssrf-guard'
import { logger } from '@/lib/server/logger'
import { ValidationError } from '@/lib/shared/errors'
import { getConnector, type ConnectorRow } from './connectors.service'
import {
  decryptUserSecrets,
  deleteUserToken,
  getUserTokenRow,
  markUserTokenError,
  saveUserToken,
  touchUserToken,
  type ConnectorUserSecrets,
} from './connector-user-tokens.service'

const log = logger.child({ component: 'assistant-connectors-user-oauth' })
const REFRESH_BUFFER_MS = 5 * 60 * 1000

/**
 * The `state` a per-person authorization returns with.
 *
 * It carries the PRINCIPAL because the callback arrives as a browser GET with no session
 * guarantee; the signature is what makes the claim trustworthy, exactly as the connector-level
 * flow trusts `connectorId` in the same way.
 */
interface UserOAuthState {
  connectorId: string
  principalId: string
  createdAt: number
}

function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  return { verifier, challenge }
}

/** The OAuth client every person's flow uses, driven off their own stored secrets. */
export function createConnectorUserOAuthProvider(
  row: ConnectorRow,
  principalId: PrincipalId,
  stored: ConnectorUserSecrets,
  request?: Request
): OAuthClientProvider {
  const oauth: ConnectorUserSecrets = { ...stored }
  const persist = async () => {
    await saveUserToken(row.id, principalId, oauth)
  }
  const callback = request ? buildCallbackUri('connector', request) : '/oauth/connector/callback'

  return {
    get redirectUrl() {
      return callback
    },
    get clientMetadata() {
      return {
        client_name: 'Quackback',
        redirect_uris: [callback],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      }
    },
    state() {
      return signOAuthState({
        connectorId: row.id,
        principalId,
        createdAt: Date.now(),
      } satisfies UserOAuthState)
    },
    clientInformation(): OAuthClientInformationMixed | undefined {
      if (!oauth.clientId) return undefined
      return { client_id: oauth.clientId, client_secret: oauth.clientSecret }
    },
    async saveClientInformation(info) {
      oauth.clientId = info.client_id
      oauth.clientSecret = 'client_secret' in info ? info.client_secret : oauth.clientSecret
      await persist()
    },
    tokens(): OAuthTokens | undefined {
      if (!oauth.accessToken) return undefined
      const expiresIn = oauth.expiresAt
        ? Math.max(0, Math.floor((new Date(oauth.expiresAt).getTime() - Date.now()) / 1000))
        : undefined
      return {
        access_token: oauth.accessToken,
        refresh_token: oauth.refreshToken,
        expires_in: expiresIn,
        token_type: 'Bearer',
      }
    },
    async saveTokens(tokens) {
      oauth.accessToken = tokens.access_token
      if (tokens.refresh_token) oauth.refreshToken = tokens.refresh_token
      if (typeof tokens.expires_in === 'number') {
        oauth.expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString()
      }
      // The endpoint a later refresh posts to. The SDK never gives it to the provider, so it is
      // recorded here while the grant is fresh; without it the person's token would expire an hour
      // after they connected and could never be renewed.
      if (!oauth.tokenEndpoint) {
        const { resolveTokenEndpoint } = await import('./oauth-provider')
        const endpoint = await resolveTokenEndpoint(row.url)
        if (endpoint) oauth.tokenEndpoint = endpoint
      }
      await persist()
    },
    async redirectToAuthorization(authorizationUrl) {
      // The same signal the workspace provider raises: the caller turns it into a redirect.
      const { ConnectorOAuthRedirect } = await import('./oauth-provider')
      throw new ConnectorOAuthRedirect(authorizationUrl)
    },
    async saveCodeVerifier(codeVerifier) {
      oauth.codeVerifier = codeVerifier
      await persist()
    },
    async codeVerifier() {
      if (!oauth.codeVerifier) {
        const pair = createPkcePair()
        oauth.codeVerifier = pair.verifier
        await persist()
      }
      return oauth.codeVerifier
    },
    async invalidateCredentials(scope) {
      if (scope === 'tokens' || scope === 'all') {
        delete oauth.accessToken
        delete oauth.refreshToken
        delete oauth.expiresAt
      }
      if (scope === 'verifier' || scope === 'all') delete oauth.codeVerifier
      if (scope === 'client' || scope === 'all') {
        delete oauth.clientId
        delete oauth.clientSecret
      }
      await persist()
    },
  }
}

/**
 * The person's usable access token, refreshed when it is about to expire.
 *
 * Returns null when this person has no authorization, which is the caller's signal to fall back
 * to the connector's workspace grant rather than to fail.
 */
export async function getValidUserAccessToken(
  row: ConnectorRow,
  principalId: PrincipalId
): Promise<string | null> {
  const tokenRow = await getUserTokenRow(row.id, principalId)
  if (!tokenRow) return null
  const oauth = decryptUserSecrets(tokenRow.secrets)
  if (!oauth.accessToken) return null

  // The same repair the workspace-level grant performs: a row written before the endpoint was
  // recorded has none, and without it the guard below returns an EXPIRED token for ever instead
  // of renewing it.
  if (!oauth.tokenEndpoint) {
    const { resolveTokenEndpoint } = await import('./oauth-provider')
    const endpoint = await resolveTokenEndpoint(row.url)
    if (endpoint) {
      oauth.tokenEndpoint = endpoint
      await saveUserToken(row.id, principalId, oauth)
    }
  }

  if (!oauth.refreshToken || !oauth.expiresAt || !oauth.tokenEndpoint) {
    return oauth.accessToken
  }

  const expiresAt = new Date(oauth.expiresAt).getTime()
  if (Date.now() < expiresAt - REFRESH_BUFFER_MS) {
    // Cheap freshness marker, so the admin screen can show who has actually used their grant.
    void touchUserToken(row.id, principalId).catch(() => {})
    return oauth.accessToken
  }

  try {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: oauth.refreshToken,
    })
    if (oauth.clientId) body.set('client_id', oauth.clientId)
    const response = await safePinnedFetch(oauth.tokenEndpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    })
    if (!response.ok) throw new Error(`refresh failed (${response.status})`)
    const json = (await response.json()) as {
      access_token?: string
      refresh_token?: string
      expires_in?: number
    }
    if (!json.access_token) throw new Error('refresh returned no access_token')
    const next: ConnectorUserSecrets = {
      ...oauth,
      accessToken: json.access_token,
      refreshToken: json.refresh_token ?? oauth.refreshToken,
      expiresAt:
        typeof json.expires_in === 'number'
          ? new Date(Date.now() + json.expires_in * 1000).toISOString()
          : oauth.expiresAt,
    }
    await saveUserToken(row.id, principalId, next)
    return next.accessToken ?? null
  } catch (err) {
    log.warn({ err, id: row.id, principalId }, 'connector user oauth refresh failed')
    // The PERSON needs to reconnect; the connector's own health is untouched on purpose.
    await markUserTokenError(row.id, principalId, 'Authorization expired')
    return oauth.accessToken
  }
}

/** Begin (or redo) one person's authorization and hand back the URL to open. */
export async function startConnectorUserOAuth(
  connectorId: ConnectorId,
  principalId: PrincipalId,
  request: Request
): Promise<{ authorizationUrl: string }> {
  const row = await getConnector(connectorId)
  if (!row) throw new ValidationError('CONNECTOR_NOT_FOUND', 'Connector not found')
  if (row.authMode !== 'oauth') {
    throw new ValidationError(
      'CONNECTOR_NOT_OAUTH',
      'This connector does not use sign-in; ask an administrator to set it up.'
    )
  }
  const existing = await getUserTokenRow(connectorId, principalId)
  const stored = existing ? decryptUserSecrets(existing.secrets) : {}
  const provider = createConnectorUserOAuthProvider(row, principalId, stored, request)
  try {
    await auth(provider, { serverUrl: row.url, fetchFn: safePinnedFetch })
    throw new ValidationError('CONNECTOR_OAUTH_READY', 'This connector is already authorized.')
  } catch (err) {
    const { ConnectorOAuthRedirect } = await import('./oauth-provider')
    if (err instanceof ConnectorOAuthRedirect) {
      return { authorizationUrl: err.authorizationUrl.toString() }
    }
    throw err
  }
}

/**
 * Finish one person's authorization from the callback's code.
 *
 * The principal comes from the SIGNED state, never from a request parameter, so a caller cannot
 * have a token written under someone else's name by editing the URL.
 */
export async function finishConnectorUserOAuth(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const origin = `${url.protocol}//${url.host}`
  const error = url.searchParams.get('error')
  if (error) {
    log.warn({ error }, 'connector user oauth callback error')
    return Response.redirect(`${origin}/oauth/connector/callback?status=error`, 302)
  }
  const state = url.searchParams.get('state')
  const code = url.searchParams.get('code')
  const parsed = state ? verifyOAuthState<UserOAuthState>(state) : null
  if (!parsed?.connectorId || !parsed.principalId || !code) {
    return Response.redirect(`${origin}/oauth/connector/callback?status=error`, 302)
  }
  const row = await getConnector(parsed.connectorId as ConnectorId)
  if (!row) {
    return Response.redirect(`${origin}/oauth/connector/callback?status=error`, 302)
  }
  const principalId = parsed.principalId as PrincipalId
  const existing = await getUserTokenRow(row.id, principalId)
  const stored = existing ? decryptUserSecrets(existing.secrets) : {}
  const provider = createConnectorUserOAuthProvider(row, principalId, stored, request)
  try {
    const { StreamableHTTPClientTransport } =
      await import('@modelcontextprotocol/sdk/client/streamableHttp.js')
    const transport = new StreamableHTTPClientTransport(new URL(row.url), {
      authProvider: provider,
      fetch: safePinnedFetch,
    })
    await transport.finishAuth(code)
    await touchUserToken(row.id, principalId)
    return Response.redirect(`${origin}/oauth/connector/callback?status=connected`, 302)
  } catch (err) {
    log.warn({ err, id: row.id, principalId }, 'connector user oauth finish failed')
    await markUserTokenError(row.id, principalId, 'Sign-in could not be completed')
    return Response.redirect(`${origin}/oauth/connector/callback?status=error`, 302)
  }
}

/** Forget one person's authorization, leaving the connector itself untouched. */
export async function disconnectConnectorUser(
  connectorId: ConnectorId,
  principalId: PrincipalId
): Promise<void> {
  await deleteUserToken(connectorId, principalId)
}
