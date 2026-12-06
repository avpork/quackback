/**
 * Renewing a person's Cassandra token - the one thing that keeps the chain working past 30 minutes.
 *
 * WHY A REFRESH IS NEEDED AT ALL. api-cassandra issues access tokens that live 1800 seconds (measured:
 * `expires_in: 1800`, and the JWT's own `exp` is 30 minutes out). A support thread can easily receive a
 * question hours after the trader last opened Quackback, so a stored token will often be stale.
 *
 * THE CLIENT SECRET IS NEVER IN THIS FILE. api-cassandra requires `client_secret_post` (its discovery
 * document lists only that method), and Quackback already keeps that secret encrypted: an admin added
 * the provider, and the secret lives at `platform_credentials` key `auth_<registrationId>`.
 * `getIdentityProviderCredentials` is the existing reader for it, so this module asks for the secret
 * rather than holding one. Nothing here needs a new environment variable or a pasted value.
 *
 * WHAT IS NOT DONE HERE. No token is logged, returned to a client, or put in an error message. On
 * failure the caller is told only that renewal did not work, because a stale credential and an
 * unreachable IdP need different words to the person but the same absence of secrets in the logs.
 */
import { logger } from '@/lib/server/logger'

const log = logger.child({ component: 'cassandra-refresh' })

/** Refuse to attempt a refresh when the provider is unreachable, rather than hanging a thread. */
const REFRESH_TIMEOUT_MS = 20_000

export interface RefreshResult {
  ok: boolean
  accessToken?: string
  refreshToken?: string | null
  expiresAt?: Date | null
  /** A safe reason only - never the provider's raw body, which can echo token material. */
  error?: string
}

/**
 * Find a provider's token endpoint from its OpenID discovery document.
 *
 * WHY THIS IS NEEDED RATHER THAN READING A COLUMN. Measured on the live stand, the Cassandra provider
 * row holds `discovery_url` ONLY - its `token_url` and `issuer` columns are null. So the token endpoint
 * has to be discovered, which is also the more robust route: it follows the provider if it moves, and
 * the document is public by design.
 *
 * Returns null when discovery cannot be read, so the caller reports a stale credential rather than
 * attempting a refresh against a guessed URL.
 */
export async function resolveTokenEndpoint(
  discoveryUrl: string,
  fetchImpl?: typeof fetch
): Promise<{ tokenEndpoint: string; issuer?: string } | null> {
  const doFetch = fetchImpl ?? fetch
  const timer = new AbortController()
  const timeout = setTimeout(() => timer.abort(), REFRESH_TIMEOUT_MS)
  try {
    const response = await doFetch(discoveryUrl, {
      headers: { accept: 'application/json' },
      signal: timer.signal,
    })
    if (!response.ok) {
      log.warn({ status: response.status }, 'openid discovery refused')
      return null
    }
    const doc = (await response.json()) as { token_endpoint?: string; issuer?: string }
    if (!doc.token_endpoint) {
      log.warn('openid discovery carried no token_endpoint')
      return null
    }
    return { tokenEndpoint: doc.token_endpoint, issuer: doc.issuer }
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError'
    log.warn({ aborted }, 'openid discovery failed')
    return null
  } finally {
    clearTimeout(timeout)
  }
}

/**
 * Exchange a refresh token for a new access token.
 *
 * `tokenEndpoint` and the credentials both come from the caller, which reads them from Quackback's own
 * provider record. That keeps this function pure HTTP: it has no opinion about where configuration
 * lives, which is what makes it testable with an injected `fetchImpl`.
 */
export async function refreshCassandraToken(input: {
  tokenEndpoint: string
  clientId: string
  clientSecret: string
  refreshToken: string
  fetchImpl?: typeof fetch
}): Promise<RefreshResult> {
  const doFetch = input.fetchImpl ?? fetch
  const timer = new AbortController()
  const timeout = setTimeout(() => timer.abort(), REFRESH_TIMEOUT_MS)
  try {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: input.refreshToken,
      client_id: input.clientId,
      client_secret: input.clientSecret,
    })

    const response = await doFetch(input.tokenEndpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body: body.toString(),
      signal: timer.signal,
    })

    // The response body is read but never surfaced: an error body can quote the request.
    let data: {
      access_token?: string
      refresh_token?: string
      expires_in?: number
      error?: string
    } = {}
    try {
      data = (await response.json()) as typeof data
    } catch {
      // A non-JSON body is reported by status alone.
    }

    if (!response.ok || !data.access_token) {
      // The server's own `error` text is NOT logged, deliberately, and this comment used to claim that
      // while the code did otherwise. A token endpoint behind a proxy or a misconfigured IdP can reflect
      // request parameters in its error string, and this request carries `refresh_token` and
      // `client_secret`. The status alone identifies the fault without risking the secret.
      log.warn({ status: response.status }, 'cassandra token refresh refused')
      return {
        ok: false,
        error: response.status === 400 ? 'refresh_rejected' : `http_${response.status}`,
      }
    }

    const expiresAt =
      typeof data.expires_in === 'number' ? new Date(Date.now() + data.expires_in * 1000) : null

    return {
      ok: true,
      accessToken: data.access_token,
      // Only present when the provider rotated it; a null here must not clear the stored one.
      refreshToken: data.refresh_token ?? null,
      expiresAt,
    }
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError'
    log.warn({ aborted }, 'cassandra token refresh failed')
    return { ok: false, error: aborted ? 'timeout' : 'network' }
  } finally {
    clearTimeout(timeout)
  }
}
