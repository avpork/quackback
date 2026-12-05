/**
 * Signing a person in to Cassandra, and exchanging a credential for a session.
 *
 * WHY THIS EXISTS SEPARATELY FROM THE CHAT CLIENT. Every Cassandra call needs a `session_token`, and
 * there is more than one way to obtain one. They are all measured on the live server, and this module
 * holds the ones that need no password held by Quackback:
 *
 *   POST /api/v1/auth/login      {email, password}
 *       -> {session_token, user:{email,...}, accounts:[...]}
 *
 *   POST /api/v1/auth/sso        {cassandra_token}
 *       -> the same, for a trader who already holds a Cassandra token (no password involved).
 *          Measured: the field name is right; a token from the MCP OAuth flow is NOT the token it
 *          wants ("Токен недействителен или истёк"), so the caller must supply the right one.
 *
 *   GET  /api/v1/auth/status     Authorization: Bearer <session_token>
 *       -> {durable, email, name, creds_valid} - how a stored session reports whether it still works.
 *
 * A SESSION TOKEN IS A CREDENTIAL. It is returned to the caller to store encrypted, never logged,
 * and never included in an error message. A password is used and immediately forgotten: it is a
 * parameter here, not state anywhere.
 */
import { logger } from '@/lib/server/logger'
import { CASSANDRA_CHAT_BASE_URL, CASSANDRA_CHAT_TIMEOUT_MS } from './cassandra-chat.client'

const log = logger.child({ component: 'cassandra-auth' })

export interface CassandraAccount {
  id: string
  label?: string
  active?: boolean
}

export interface CassandraSession {
  sessionToken: string
  email: string
  name?: string
  accounts: CassandraAccount[]
  activeAccountId?: string
}

export type CassandraSessionResult =
  | { ok: true; session: CassandraSession }
  | {
      ok: false
      error: string
      /** For a rejected credential the server's own words, which are informative. */ message?: string
    }

interface RawLoginResponse {
  session_token?: string
  user?: { email?: string; id?: string }
  name?: string
  accounts?: CassandraAccount[]
  active_account?: string
  error?: string
}

/** Shared shape check: both login routes answer with the same body. */
function readSession(data: RawLoginResponse): CassandraSessionResult {
  const token = data.session_token
  if (!token) return { ok: false, error: 'no_session_token', message: data.error }
  return {
    ok: true,
    session: {
      sessionToken: token,
      email: data.user?.email ?? '',
      name: data.name,
      accounts: Array.isArray(data.accounts) ? data.accounts : [],
      activeAccountId: data.active_account,
    },
  }
}

async function postJson(
  path: string,
  body: Record<string, unknown>,
  deps: { baseUrl?: string; fetchImpl?: typeof fetch }
): Promise<{ status: number; data: RawLoginResponse }> {
  const baseUrl = deps.baseUrl ?? CASSANDRA_CHAT_BASE_URL
  const doFetch = deps.fetchImpl ?? fetch
  const timer = new AbortController()
  const t = setTimeout(() => timer.abort(), CASSANDRA_CHAT_TIMEOUT_MS)
  try {
    const response = await doFetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: '*/*', origin: baseUrl },
      body: JSON.stringify(body),
      signal: timer.signal,
    })
    let data: RawLoginResponse = {}
    try {
      data = (await response.json()) as RawLoginResponse
    } catch {
      // A non-JSON body is reported by status alone; the token never appears in it.
    }
    return { status: response.status, data }
  } finally {
    clearTimeout(t)
  }
}

/**
 * Sign in with an email and password.
 *
 * The password belongs to the person, not to Quackback: a caller should use this only to complete an
 * action the person just took, and must never persist what was passed in. What comes back is the
 * session token, which is what gets stored (encrypted).
 */
export async function loginWithPassword(input: {
  email: string
  password: string
  baseUrl?: string
  fetchImpl?: typeof fetch
}): Promise<CassandraSessionResult> {
  try {
    const { status, data } = await postJson(
      '/api/v1/auth/login',
      { email: input.email, password: input.password },
      input
    )
    if (status !== 200) {
      // The server says "Неверный логин или пароль" here; that text is useful to the person and
      // reveals nothing about our side.
      log.info({ status }, 'cassandra login rejected')
      return {
        ok: false,
        error: status === 401 ? 'invalid_credentials' : `http_${status}`,
        message: data.error,
      }
    }
    return readSession(data)
  } catch (err) {
    log.warn({ err }, 'cassandra login failed')
    return { ok: false, error: 'network' }
  }
}

/**
 * Exchange a Cassandra token the person already holds for a session - no password involved.
 *
 * This is the per-person path that needs no secret from the trader beyond a token they already have.
 * The caller supplies the token; it is never logged.
 */
export async function loginWithCassandraToken(input: {
  cassandraToken: string
  baseUrl?: string
  fetchImpl?: typeof fetch
}): Promise<CassandraSessionResult> {
  try {
    const { status, data } = await postJson(
      '/api/v1/auth/sso',
      { cassandra_token: input.cassandraToken },
      input
    )
    if (status !== 200) {
      log.info({ status }, 'cassandra sso token rejected')
      return {
        ok: false,
        error: status === 401 ? 'token_rejected' : `http_${status}`,
        message: data.error,
      }
    }
    return readSession(data)
  } catch (err) {
    log.warn({ err }, 'cassandra sso exchange failed')
    return { ok: false, error: 'network' }
  }
}

/**
 * Whether a stored session still works, and whose it is.
 *
 * A support desk keeps sessions for a long time, so this is how a stale one is detected before a
 * trader's question silently fails. Reported as a plain result; the token never leaves this module.
 */
export async function checkCassandraSession(input: {
  sessionToken: string
  baseUrl?: string
  fetchImpl?: typeof fetch
}): Promise<{ valid: boolean; email?: string; name?: string }> {
  const baseUrl = input.baseUrl ?? CASSANDRA_CHAT_BASE_URL
  const doFetch = input.fetchImpl ?? fetch
  try {
    const response = await doFetch(`${baseUrl}/api/v1/auth/status`, {
      headers: { accept: '*/*', authorization: `Bearer ${input.sessionToken}` },
    })
    if (!response.ok) return { valid: false }
    const data = (await response.json()) as { email?: string; name?: string }
    return { valid: true, email: data.email, name: data.name }
  } catch {
    return { valid: false }
  }
}
