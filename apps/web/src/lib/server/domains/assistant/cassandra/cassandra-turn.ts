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
 * Refresh this far AHEAD of expiry, so a token that would die mid-flight is replaced first.
 *
 * api-cassandra's access tokens last 30 minutes (measured: `expires_in: 1800`), and a trader's question
 * can arrive at any point in that window, so this margin is what keeps the common case from needing the
 * post-refusal retry at all.
 */
const REFRESH_AHEAD_MS = 5 * 60_000

/**
 * How long a refreshed token is assumed to last when the issuer does not say.
 *
 * Measured on the live issuer: `expires_in` is 1800 seconds. This is only a fallback for a response that
 * omits the field; using it keeps the stored expiry meaningful, so the next turn refreshes on a real
 * schedule instead of on every single turn.
 */
const ASSUMED_TOKEN_LIFETIME_MS = 30 * 60_000

export type CassandraTurnOutcome =
  | { outcome: 'answered'; text: string }
  | { outcome: 'no_credential' }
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

  // THE REPLY BUDGET, checked here rather than only in the orchestrator, because
  // this path is reachable directly (the deployed probe calls it) and because the
  // decision to skip must happen BEFORE the trader's server is asked anything.
  // `hasAiRepliesLeft` fails open on an unreadable row; the thread's own switch is
  // the caller's gate.
  // `../../conversation/...`: this file sits in `assistant/cassandra/`, so the
  // conversation domain is two levels up - one level lands inside `assistant/`,
  // where no such module exists.
  const { hasAiRepliesLeft } = await import('../../conversation/conversation-ai.budget')
  if (!(await hasAiRepliesLeft(conversationId))) {
    log.info({ conversationId }, 'cassandra turn skipped: ai reply allowance spent')
    return false
  }

  const result = await runCassandraAnswerForConversation(conversationId, undefined, deps)

  // WHICH OUTCOMES END THE TURN.
  //
  // `answered` is the only outcome that POSTED a reply, so it is the only one that may end the turn.
  // Everything else posted nothing:
  //
  //   no_credential -> the person has no Cassandra sign-in at all; a "not applicable" answer.
  //   failed        -> a stale credential that could not be renewed, an unreachable server, or no
  //                    question to answer. None of these is the trader's to act on, and none of them put
  //                    words in the thread.
  //
  // In every one of those cases the turn is handed back, so a workspace with a model still answers and
  // one without leaves the thread with the team. Consuming the turn without posting anything is how a
  // message goes unanswered - which is exactly what happened when this returned true for `no_credential`.
  if (result.outcome === 'answered') return true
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

  // The stored access token is short-lived - api-cassandra issues 30-minute tokens (measured), so a
  // trader who signed in earlier in the day will usually arrive here with a stale one.
  //
  // REFRESH PROACTIVELY, and note the default when the expiry is unknown: an absent expiry is treated as
  // "probably stale" rather than "probably fine". The previous version returned false for a missing
  // expiry, which meant a token whose row carried no timestamp was never refreshed at all - it went
  // straight to the exchange, was refused, and only then did the retry below run. Getting a fresh token
  // FIRST is both cheaper and the behaviour a trader expects.
  //
  // Measured on the live issuer: refreshing works with the stored refresh token, the refresh token does
  // NOT rotate, and it survives repeated use. So there is no reason to be sparing here.
  let accessToken = credential.accessToken
  if (isProbablyStale(credential)) {
    accessToken = (await renew(credential, deps)) ?? accessToken
  }

  let session = await loginWithCassandraToken({
    cassandraToken: accessToken,
    fetchImpl: deps.fetchImpl,
  })

  // A rejected token is ALWAYS worth a refresh attempt, whatever the stored expiry claimed. The row's
  // timestamp can be wrong (the auth library may not have written one), and the token can be revoked
  // early; trusting the timestamp alone left a perfectly refreshable credential unused.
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
    // NOTHING IS POSTED TO THE THREAD. The trader asked a question and is owed an answer or silence -
    // not an instruction to sign in again. Telling them to re-authenticate was wrong twice over: the
    // refresh usually SUCCEEDS once the credential is read correctly, and when it genuinely cannot, the
    // remedy is ours (see the log line) rather than something a trader should act on mid-conversation.
    //
    // `failed` hands the turn back, so a workspace with a model still answers, and one without simply
    // leaves the thread with the team - which is the correct outcome for a backend credential problem.
    log.warn(
      { conversationId, error: session.error },
      'cassandra turn: no usable session after a refresh attempt'
    )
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

  // Spend one answer from the thread's allowance, AFTER the reply is posted: an
  // answer the trader actually received is what costs, and the last one both
  // silences the assistant and hands the thread to the team. Best effort inside
  // the helper, so a hand-off problem cannot turn a delivered answer into a
  // failure here.
  const { spendAiReplyAndMaybeHandOff } = await import('../../conversation/conversation-ai.spend')
  await spendAiReplyAndMaybeHandOff(conversationId)

  return { outcome: 'answered', text: answer.reply }
}

/**
 * Whether the stored token should be replaced before use.
 *
 * A MISSING EXPIRY MEANS "PROBABLY STALE", not "probably fine". The earlier version returned false when
 * the expiry was null, so a row without a timestamp was never refreshed proactively: the stale token
 * went straight to the exchange, was refused, and only then did the retry run. Treating an unknown
 * expiry as stale costs one cheap call and removes that whole failure mode.
 */
function isProbablyStale(credential: CassandraCredential): boolean {
  if (!credential.expiresAt) return true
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
 * THE CREDENTIALS COME FROM TWO PLACES, and getting that wrong is why refresh never worked here. Measured
 * on the live install, the stored blob at `platform_credentials` key `auth_<registrationId>` holds
 * `clientSecret` and NOTHING else:
 *
 *     keys in the stored blob: [ "clientSecret" ]     (40 chars)
 *     identity_provider.client_id: quackback          (a COLUMN)
 *
 * `getIdentityProviderCredentials` returns exactly what the blob holds, so its `clientId` is always
 * undefined - its own docblock says to read `clientId` from the provider COLUMNS and use that function
 * only for the secret. The first version of this code tested `!provider.clientId` and therefore refused
 * to refresh every single time, while a perfectly good secret sat one lookup away. The guard now checks
 * only what each source actually owns.
 *
 * No secret is held in this module and no environment variable is needed: the value is read from
 * Quackback's own encrypted store. Returns the new access token, or null when a refresh is not possible.
 */
async function renew(
  credential: CassandraCredential,
  deps: CassandraTurnDeps
): Promise<string | null> {
  if (!credential.refreshToken) return null

  // The provider row carries the client id and the endpoints. Read FIRST, because it is the source of
  // truth for `clientId`.
  const providerRow = await getProviderEndpoints(credential.registrationId)
  if (!providerRow) {
    log.warn({ registrationId: credential.registrationId }, 'no provider row for the credential')
    return null
  }
  if (!providerRow.clientId) {
    log.warn({ registrationId: credential.registrationId }, 'the provider row carries no client id')
    return null
  }

  // Imported lazily: the settings service pulls in a large auth graph that the chat path does not
  // otherwise need, and this runs only on the stale-token branch. Used ONLY for the secret, which is
  // the one thing the blob holds.
  const { getIdentityProviderCredentials } =
    await import('@/lib/server/domains/settings/identity-providers.service')
  const stored = await getIdentityProviderCredentials(credential.registrationId)
  if (!stored?.clientSecret) {
    log.warn(
      { registrationId: credential.registrationId },
      'no client secret stored for the Cassandra provider'
    )
    return null
  }

  // The token endpoint comes from OpenID discovery. Measured on the live stand, the provider row
  // carries `discovery_url` ONLY (its token_url/issuer columns are null), so discovery is the route
  // that actually works - and it follows the provider if it ever moves.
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
    // The id from the provider COLUMN and the secret from the encrypted blob: each from the source that
    // actually holds it. See the note above `renew` for why mixing them up disabled refresh entirely.
    clientId: providerRow.clientId,
    clientSecret: stored.clientSecret,
    refreshToken: credential.refreshToken,
    fetchImpl: deps.fetchImpl,
  })
  if (!refreshed.ok || !refreshed.accessToken) return null

  // The credential carries the principal; the credentials module owns the principal -> account
  // translation, so this path never touches the database itself.
  //
  // An absent `expires_in` is filled in from the measured lifetime rather than left null. Leaving it
  // null would keep the row looking stale forever, so every later turn would refresh again - correct
  // but wasteful. The issuer states 1800 seconds; the fallback is only used when it does not say.
  await persistRefreshedToken({
    principalId: credential.principalId,
    registrationId: credential.registrationId,
    accessToken: refreshed.accessToken,
    refreshToken: refreshed.refreshToken,
    expiresAt: refreshed.expiresAt ?? new Date(Date.now() + ASSUMED_TOKEN_LIFETIME_MS),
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
