/**
 * The whole feature, in one place: a trader's question becomes an answer in their support thread.
 *
 * WHAT THIS REPLACES, AND WHY. My first attempt assumed ai.iieasy.ru was only a toolbox of MCP tools
 * and that a language model had to run on Quackback's side, so I wired 116 tools, per-tool policies and
 * an OpenAI-compatible endpoint into the assistant. The owner corrected it and measurement agreed with
 * him: their server accepts a QUESTION and returns an ANSWER, running its own model and its own tools.
 * Measured on the live server:
 *
 *   POST ai.iieasy.ru/api/v1/auth/sso  {"cassandra_token": <the trader's JWT>}
 *     -> {session_token, user, accounts}      (no ticket and no password: the JWT IS the credential)
 *   POST ai.iieasy.ru/api/v1/chat      Authorization: Bearer <session_token>
 *     {"message_id","turn_id","message","shown_cards","images"}
 *     -> {"reply": "...", "tools_used": [...], "model_info": {...}}
 *
 * So this path needs no model on our side at all - only two HTTP calls. The trader's JWT comes from the
 * sign-in Quackback already performed (see cassandra-credentials.ts), which is why nothing extra is
 * asked of the person.
 *
 * WHO THE ANSWER IS ABOUT. The sso call carries the trader's OWN token, so the server answers about
 * THEM. That is the personalisation the task called for, and it is why a shared token would be a
 * cross-account leak rather than a shortcut.
 *
 * QUACKBACK IS NEVER TOLD A PASSWORD. The password is typed once, on Cassandra's own sign-in page,
 * during the OIDC flow that already exists. What Quackback stores is the resulting token, which the
 * identity provider can revoke.
 */
// Type-only: this module never queries the database itself, it passes a handle to the credentials
// module, which owns the principal -> account translation.
import type { db } from '@/lib/server/db'
import { logger } from '@/lib/server/logger'
import { appendAssistantReply } from '@/lib/server/domains/conversation/conversation.service'
import type { ConversationId } from '@quackback/ids'
import { ensureAssistantPrincipal } from '../assistant.principal'
import { askCassandra } from './cassandra-chat.http'
import { loginWithCassandraToken, checkCassandraSession } from './cassandra-auth.http'
import {
  getCassandraCredential,
  getProviderEndpoints,
  persistRefreshedToken,
  type CassandraCredential,
} from './cassandra-credentials'
import { refreshCassandraToken, resolveTokenEndpoint } from './cassandra-token-refresh'
import { getLatestInvolvement } from '../assistant.involvement'

const log = logger.child({ component: 'cassandra-turn' })

/**
 * Shown in the thread when the person HAD a Cassandra sign-in whose access has since expired.
 *
 * Posted only to someone who actually has a Cassandra account row, so it is a targeted, actionable
 * message. It is deliberately NOT posted for the far more common case of an anonymous visitor, who has
 * no Cassandra account at all - see the `no_credential` branch, which stays silent.
 */
const STALE_CREDENTIAL_REPLY =
  'Не удалось получить ответ: срок доступа к Cassandra истёк. ' +
  'Войдите в Quackback заново и повторите вопрос.'

/** Refresh slightly before expiry, so a token that dies mid-flight is not the common case. */
const REFRESH_AHEAD_MS = 60_000

export type CassandraTurnOutcome =
  | { outcome: 'answered'; text: string }
  | { outcome: 'no_credential' }
  | { outcome: 'stale_credential' }
  | { outcome: 'failed'; error: string }

export interface CassandraTurnDeps {
  /** Injected for tests, so the whole chain runs without network access. */
  fetchImpl?: typeof fetch
  /** Overrides the reply posting, so a test can assert what would be posted. */
  postReply?: (conversationId: ConversationId, text: string) => Promise<void>
  /** Overrides the database handle, for tests that exercise a refresh without a live database. */
  execDb?: typeof db
}

/**
 * Whether this turn should be answered from Cassandra, and if so, do it.
 *
 * THE ENTRY POINT THE ORCHESTRATOR CALLS. It lives here rather than in the orchestrator for two reasons:
 * the decision and the work belong together, and the orchestrator sits under a 400-line lint ceiling
 * that this logic would have pushed past.
 *
 * WHY IT RUNS BEFORE THE MODEL GATES. ai.iieasy.ru accepts a question and returns an answer, running its
 * own model and tools; the trader's own token decides whose data is described. So there is nothing for a
 * language model here, and `isAssistantConfigured()` must not gate it: that gate exists to refuse a turn
 * when no OpenAI key is set, which is precisely the install this feature is for.
 *
 * ORDER MATTERS FOR COST. The cheapest decisive check runs first: whether the person has a Cassandra
 * sign-in at all. Most widget conversations belong to someone who does not, and for them this returns
 * after one indexed lookup, without reading the thread.
 *
 * Returns true when this path handled the turn (whether or not it produced an answer), so the caller
 * stops rather than falling through to the model and answering twice.
 */
export async function tryCassandraAnswer(
  conversationId: ConversationId,
  opts?: { surface?: 'widget' | 'workflow_step' },
  deps: CassandraTurnDeps = {}
): Promise<boolean> {
  // A workflow graph that asked Quinn to answer wants Quinn, not this.
  if ((opts?.surface ?? 'widget') !== 'widget') return false

  // THE CHEAPEST DECISIVE GATE FIRST, and the order is deliberate: one indexed lookup, no settings
  // round trip. Most widget conversations belong to someone with no Cassandra account, and for them
  // this returns before reading any workspace configuration - so the messenger-config read below still
  // happens, as before, only when a turn could actually be answered.
  const { hasCassandraCredential } = await import('./cassandra-credentials')
  if (!(await hasCassandraCredential(conversationId))) return false

  const { getMessengerConfig } = await import('@/lib/server/domains/settings/settings.widget')
  const messenger = await getMessengerConfig()
  if (messenger.assistant?.respond !== true) return false

  const result = await runCassandraAnswerForConversation(conversationId, undefined, deps)

  // WHICH OUTCOMES END THE TURN, and why the distinction matters.
  //
  //   answered         -> a reply was posted; the turn is done.
  //   stale_credential -> a reply explaining the expiry was posted; also done.
  //   no_credential    -> NOTHING was posted. This is a "not applicable" answer, so the turn must be
  //                       left to whatever else the workspace has (the model), not consumed.
  //   failed           -> nothing was posted and no explanation was owed; likewise fall through.
  //
  // Only the two that actually spoke may end the turn. Returning true for `no_credential` used to
  // swallow a message silently when the cheap gate and the real lookup disagreed - for instance when
  // the account row changed between the two reads.
  if (result.outcome === 'answered' || result.outcome === 'stale_credential') return true
  log.info(
    { conversationId, outcome: result.outcome },
    'cassandra turn not applicable; falling through'
  )
  return false
}

/**
 * Answer one trader question into one conversation.
 *
 * Never throws for the ordinary failure of "this person has no usable credential": that case posts a
 * short explanatory reply, because a support thread with no visible answer is worse than a thread that
 * says why. Returns what happened so a caller or a test can assert on it.
 */
export async function runCassandraAnswerForConversation(
  conversationId: ConversationId,
  question?: string,
  deps: CassandraTurnDeps = {}
): Promise<CassandraTurnOutcome> {
  const credential = await getCassandraCredential(conversationId)
  if (!credential) {
    // SILENT, and that matters. Most widget conversations belong to people with no Cassandra account:
    // an anonymous portal visitor, or a trader who has never signed in through Cassandra. A notice
    // here would be posted to nearly every visitor, so this branch produces no message at all.
    log.info({ conversationId }, 'cassandra turn: the person has no Cassandra sign-in')
    return { outcome: 'no_credential' }
  }

  // A human already has this thread, so the assistant does not answer over them.
  const latest = await getLatestInvolvement(conversationId)
  if (latest?.status === 'handed_off') {
    log.info({ conversationId }, 'cassandra turn skipped: a human has this thread')
    return { outcome: 'failed', error: 'handed_off' }
  }

  // The question is the newest thing the visitor said - the same text the model turn answers.
  const trimmed = (question ?? (await readLatestVisitorQuestion(conversationId)) ?? '').trim()
  if (!trimmed) {
    log.warn({ conversationId }, 'cassandra turn skipped: no visitor question in the thread')
    return { outcome: 'failed', error: 'no_question' }
  }

  // The stored access token may be old. Renew only when it is actually near/past expiry, so the common
  // case costs no extra call.
  let accessToken = credential.accessToken
  if (isNearExpiry(credential)) {
    accessToken = (await renew(credential, deps)) ?? accessToken
  }

  let session = await loginWithCassandraToken({
    cassandraToken: accessToken,
    fetchImpl: deps.fetchImpl,
  })

  // A rejected token is worth exactly one refresh attempt before telling the person to sign in again.
  if (!session.ok && session.error === 'token_rejected') {
    const renewed = await renew(credential, deps)
    if (renewed) {
      accessToken = renewed
      session = await loginWithCassandraToken({
        cassandraToken: accessToken,
        fetchImpl: deps.fetchImpl,
      })
    }
  }

  if (!session.ok) {
    // DISTINGUISH "YOUR CREDENTIAL IS DEAD" FROM "THE SERVER DID NOT ANSWER". Both are `!ok`, but only
    // the first is the person's to fix. Telling someone to sign in again because a host was briefly
    // unreachable is a false diagnosis, and it also suppressed the fallback model, since
    // `stale_credential` is treated as having spoken.
    if (session.error === 'token_rejected') {
      log.warn({ conversationId }, 'cassandra turn: the stored credential was rejected')
      await postReply(conversationId, STALE_CREDENTIAL_REPLY, deps)
      return { outcome: 'stale_credential' }
    }
    // Unreachable, timed out, or a server fault: nothing the person can act on, and no explanation is
    // owed for a transient condition. Fall through so a configured model can still answer.
    log.warn({ conversationId, error: session.error }, 'cassandra turn: could not reach the server')
    return { outcome: 'failed', error: session.error ?? 'unreachable' }
  }

  const answer = await askCassandra({
    sessionToken: session.session.sessionToken,
    question: trimmed,
    fetchImpl: deps.fetchImpl,
  })

  if (!answer.ok || !answer.reply) {
    const error = answer.error ?? 'unknown'
    log.warn({ conversationId, error }, 'cassandra turn: the server gave no answer')
    // Nothing is posted for an empty reply: an empty message in a support thread helps nobody.
    return { outcome: 'failed', error }
  }

  // The server names the tools it chose; recording them makes a wrong answer diagnosable later without
  // asking the server again. Log only - the trader sees their answer, not the plumbing.
  log.info(
    { conversationId, tools: answer.toolsUsed, model: answer.model, traceId: answer.traceId },
    'cassandra turn answered'
  )

  await postReply(conversationId, answer.reply, deps)
  return { outcome: 'answered', text: answer.reply }
}

/** Whether the stored token is close enough to expiry that a refresh is worth attempting. */
function isNearExpiry(credential: CassandraCredential): boolean {
  if (!credential.expiresAt) return false
  return credential.expiresAt.getTime() - Date.now() < REFRESH_AHEAD_MS
}

/**
 * The text of the newest message from the visitor - the question being answered.
 *
 * Read through the same thread loader the model turn uses, so both paths agree on what "the customer
 * just said". Returns null when the newest message is not the visitor's (an agent writing in a thread
 * is not asking anything) or when it carries no text.
 */
async function readLatestVisitorQuestion(conversationId: ConversationId): Promise<string | null> {
  const { loadConversationThread } = await import('../assistant.thread')
  const rows = await loadConversationThread(conversationId)
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i]
    if (!row) continue
    if (row.senderType !== 'visitor') return null
    const content = typeof row.content === 'string' ? row.content.trim() : ''
    return content || null
  }
  return null
}

/**
 * Attempt a genuine refresh and persist the result.
 *
 * The client secret is read from Quackback's own encrypted store, so this module holds no secret and
 * needs no new environment variable. Returns the new access token, or null when a refresh is not
 * possible - a missing refresh token, a missing secret, or a refused exchange.
 */
async function renew(
  credential: CassandraCredential,
  deps: CassandraTurnDeps
): Promise<string | null> {
  if (!credential.refreshToken) return null

  // Imported lazily: the settings service pulls in a large auth graph that the chat path does not
  // otherwise need, and this runs only on the stale-token branch.
  const { getIdentityProviderCredentials } =
    await import('@/lib/server/domains/settings/identity-providers.service')
  const provider = await getIdentityProviderCredentials(credential.registrationId)
  if (!provider?.clientId || !provider.clientSecret) {
    log.warn(
      { registrationId: credential.registrationId },
      'no client secret stored for the Cassandra provider'
    )
    return null
  }

  // The token endpoint comes from OpenID discovery. Measured on the live stand, the provider row
  // carries `discovery_url` ONLY (its token_url/issuer columns are null), so discovery is the route
  // that actually works - and it follows the provider if it ever moves.
  const providerRow = await getProviderEndpoints(credential.registrationId)
  if (!providerRow) {
    log.warn({ registrationId: credential.registrationId }, 'no provider row for the credential')
    return null
  }

  let tokenEndpoint = providerRow.tokenUrl
  if (!tokenEndpoint && providerRow.discoveryUrl) {
    const resolved = await resolveTokenEndpoint(providerRow.discoveryUrl, deps.fetchImpl)
    tokenEndpoint = resolved?.tokenEndpoint ?? null
  }
  if (!tokenEndpoint && providerRow.issuer) {
    // Last resort: the conventional path beside the issuer.
    tokenEndpoint = `${providerRow.issuer.replace(/\/$/, '')}/connect/token`
  }
  if (!tokenEndpoint) {
    log.warn({ registrationId: credential.registrationId }, 'no token endpoint for the provider')
    return null
  }

  const refreshed = await refreshCassandraToken({
    tokenEndpoint,
    clientId: provider.clientId,
    clientSecret: provider.clientSecret,
    refreshToken: credential.refreshToken,
    fetchImpl: deps.fetchImpl,
  })
  if (!refreshed.ok || !refreshed.accessToken) return null

  // The credential carries the principal; the credentials module owns the principal -> account
  // translation, so this path never touches the database itself.
  await persistRefreshedToken({
    principalId: credential.principalId,
    registrationId: credential.registrationId,
    accessToken: refreshed.accessToken,
    refreshToken: refreshed.refreshToken,
    expiresAt: refreshed.expiresAt,
    execDb: deps.execDb,
  })
  return refreshed.accessToken
}

/**
 * Put a reply in the thread as the assistant.
 *
 * This is the SAME primitive the model-driven assistant uses, so the message is an ordinary
 * agent-authored reply: the trader sees it, it belongs to the thread, and it needs no special
 * rendering. `waiting: false` because an answer that arrived is not a handoff.
 *
 * The author is the assistant's own service principal, so attribution stays correct. It is created on
 * demand, which is safe: the principal is a stable workspace identity found by its discriminator.
 */
async function postReply(
  conversationId: ConversationId,
  text: string,
  deps: CassandraTurnDeps
): Promise<void> {
  if (deps.postReply) {
    await deps.postReply(conversationId, text)
    return
  }
  const author = await ensureAssistantPrincipal()
  await appendAssistantReply(
    conversationId,
    text,
    {
      principalId: author.id,
      displayName: author.displayName ?? undefined,
      avatarUrl: author.avatarUrl ?? undefined,
    },
    { waiting: false }
  )
}

/** Whether the stored credential still works - for a check that posts nothing into a thread. */
export async function isCassandraCredentialUsable(
  conversationId: ConversationId,
  deps: { fetchImpl?: typeof fetch } = {}
): Promise<boolean> {
  const credential = await getCassandraCredential(conversationId)
  if (!credential) return false
  const status = await checkCassandraSession({
    sessionToken: credential.accessToken,
    fetchImpl: deps.fetchImpl,
  })
  return status.valid
}
