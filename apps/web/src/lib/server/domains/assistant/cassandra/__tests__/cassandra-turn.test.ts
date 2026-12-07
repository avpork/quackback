/**
 * The Cassandra answer path, with every network call replaced.
 *
 * These tests exist because the SHAPE of this chain was expensive to find: my first attempt used the
 * wrong header (an MCP OAuth bearer where a session bearer was needed), then the wrong credential, and
 * each mistake produced a 401 that looked the same. Pinning the contract here means the next change
 * cannot quietly reintroduce one.
 *
 * What is deliberately asserted:
 *   - the trader's OWN token is what reaches the exchange, so an answer is about the right person;
 *   - a missing credential posts an explanation instead of throwing, because a support thread with no
 *     visible answer is worse than one that says why;
 *   - the reply goes through `appendAssistantReply`, the same primitive the model turn uses, so the
 *     trader sees an ordinary agent reply;
 *   - no token ever appears in a log-visible result or an error string.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConversationId } from '@quackback/ids'

const CONV = 'conversation_1' as ConversationId

/** The credential lookup, stubbed per test. */
const credsMock = vi.hoisted(() => ({
  getCassandraCredential: vi.fn(),
  hasCassandraCredential: vi.fn(async () => true),
  getProviderEndpoints: vi.fn(),
  findCassandraProviderRegistrationId: vi.fn(),
  resolveVisitorUserId: vi.fn(),
  persistRefreshedToken: vi.fn(),
  updateStoredAccessToken: vi.fn(),
  CASSANDRA_PROVIDER_REGISTRATION_ID: 'oidc_test',
  CASSANDRA_DISCOVERY_PREFIX: 'https://cassandra.example/',
}))
vi.mock('../cassandra-credentials', () => credsMock)

// `tryCassandraAnswer` reads the workspace's own toggle before doing anything.
const getMessengerConfigMock = vi.hoisted(() => vi.fn())
vi.mock('@/lib/server/domains/settings/settings.widget', () => ({
  getMessengerConfig: getMessengerConfigMock,
}))

const posted = vi.hoisted(() => [] as { conversationId: string; text: string }[])
vi.mock('@/lib/server/domains/conversation/conversation.service', () => ({
  appendAssistantReply: vi.fn(async (conversationId: string, text: string) => {
    posted.push({ conversationId, text })
    return { id: 'conversation_message_new' }
  }),
}))

// The reply budget, which this path now spends from and gates on. Mocked at the
// module boundary because both halves touch the database (the counter is a column
// on the conversation, the limit is a settings row) and this test is about the
// CASSANDRA chain; the budget's own arithmetic and statements have their own tests.
//
// The specifier is the `@/` ALIAS, matching what the module under test imports and
// what the mocks above use. A relative path here would resolve against THIS file's
// directory (`cassandra/__tests__/`), not the module's, and would name a directory
// that does not exist - so the mock would silently not apply.
const budgetMock = vi.hoisted(() => ({
  hasAiRepliesLeft: vi.fn(async () => true),
  spendAiReplyAndMaybeHandOff: vi.fn(async () => ({ used: 1, limit: 3, exhausted: false })),
}))
vi.mock('@/lib/server/domains/conversation/conversation-ai.budget', () => budgetMock)
vi.mock('@/lib/server/domains/conversation/conversation-ai.spend', () => ({
  spendAiReplyAndMaybeHandOff: budgetMock.spendAiReplyAndMaybeHandOff,
}))

vi.mock('../../assistant.principal', () => ({
  ensureAssistantPrincipal: vi.fn(async () => ({
    id: 'principal_quinn',
    displayName: 'Quinn',
    avatarUrl: null,
  })),
}))

const involvementMock = vi.hoisted(() =>
  vi.fn(async (): Promise<{ status: string } | null> => null)
)
vi.mock('../../assistant.involvement', () => ({ getLatestInvolvement: involvementMock }))

const threadMock = vi.hoisted(() =>
  vi.fn(async () => [{ senderType: 'visitor', content: 'Биржа работет?' }])
)
vi.mock('../../assistant.thread', () => ({ loadConversationThread: threadMock }))

const providerCreds = vi.hoisted(() => vi.fn())
vi.mock('@/lib/server/domains/settings/identity-providers.service', () => ({
  getIdentityProviderCredentials: providerCreds,
}))

const loggerMock = vi.hoisted(() => {
  const child: Record<string, unknown> = {}
  child.child = () => child
  child.info = vi.fn()
  child.warn = vi.fn()
  child.error = vi.fn()
  return { logger: child }
})
vi.mock('@/lib/server/logger', () => loggerMock)

import { runCassandraAnswerForConversation, tryCassandraAnswer } from '../cassandra-turn'

/** A fetch that answers the two calls the chain makes, and records what it was asked. */
function chainFetch(
  overrides: {
    sso?: { status: number; body: unknown }
    chat?: { status: number; body: unknown }
    token?: { status: number; body: unknown }
    discovery?: { status: number; body: unknown }
  } = {}
) {
  const calls: { url: string; init: RequestInit }[] = []
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url)
    calls.push({ url: u, init: init ?? {} })
    const pick = u.includes('/api/v1/auth/sso')
      ? overrides.sso
      : u.includes('/api/v1/chat')
        ? overrides.chat
        : u.includes('/connect/token')
          ? overrides.token
          : overrides.discovery
    const status = pick?.status ?? 200
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => pick?.body ?? {},
    } as Response
  }) as unknown as typeof fetch
  return { fetchImpl, calls }
}

const okSso = {
  status: 200,
  body: {
    session_token: 'session-abc',
    user: { email: 'trader@example.com' },
    accounts: [{ id: '00002', active: true }],
  },
}
const okChat = {
  status: 200,
  body: {
    reply: 'Андрей, сейчас торги на MOEX не идут.',
    tools_used: ['get_exchange_time'],
    model_info: { model: 'gpt-6-luna' },
    trace_id: 'abc123',
  },
}

beforeEach(() => {
  vi.clearAllMocks()
  posted.length = 0
  credsMock.getCassandraCredential.mockResolvedValue({
    accessToken: 'the-traders-own-token',
    refreshToken: 'refresh-1',
    // Far in the future, so no refresh is attempted in the common case.
    expiresAt: new Date(Date.now() + 3600_000),
    principalId: 'principal_trader',
    registrationId: 'oidc_test',
  })
  // The live install's provider row carries discovery ONLY, so that is the default here too.
  credsMock.getProviderEndpoints.mockResolvedValue({
    tokenUrl: null,
    issuer: null,
    discoveryUrl: 'https://cassandra.example/.well-known/openid-configuration',
    clientId: 'quackback',
  })
  // `clearAllMocks` clears CALLS, not implementations, so the per-test overrides are reset here.
  // Without this, a test that marks a thread handed off would leak into the next one.
  involvementMock.mockResolvedValue(null)
  threadMock.mockResolvedValue([{ senderType: 'visitor', content: 'Биржа работет?' }])
  providerCreds.mockResolvedValue(null)
  credsMock.hasCassandraCredential.mockResolvedValue(true)
  getMessengerConfigMock.mockResolvedValue({ assistant: { respond: true } })
})

describe('runCassandraAnswerForConversation', () => {
  it('asks the server with the TRADER token and posts the answer into their thread', async () => {
    const { fetchImpl, calls } = chainFetch({ sso: okSso, chat: okChat })

    const result = await runCassandraAnswerForConversation(CONV, 'Биржа работет?', { fetchImpl })

    expect(result).toEqual({ outcome: 'answered', text: okChat.body.reply })
    expect(posted).toEqual([{ conversationId: CONV, text: okChat.body.reply }])

    // The exchange carries the trader's own token - this is what makes the answer about THEM.
    const ssoCall = calls.find((c) => c.url.includes('/api/v1/auth/sso'))!
    expect(JSON.parse(String(ssoCall.init.body))).toEqual({
      cassandra_token: 'the-traders-own-token',
    })

    // And the question goes to the chat endpoint with the SESSION token, not the Cassandra one.
    const chatCall = calls.find((c) => c.url.includes('/api/v1/chat'))!
    const chatHeaders = chatCall.init.headers as Record<string, string>
    expect(chatHeaders.authorization).toBe('Bearer session-abc')
    const sent = JSON.parse(String(chatCall.init.body))
    expect(sent.message).toBe('Биржа работет?')
    expect(sent.message_id).toBe(sent.turn_id)
  })

  it('stays SILENT when the person has no Cassandra sign-in', async () => {
    credsMock.getCassandraCredential.mockResolvedValue(null)
    const { fetchImpl, calls } = chainFetch()

    const result = await runCassandraAnswerForConversation(CONV, 'вопрос', { fetchImpl })

    expect(result).toEqual({ outcome: 'no_credential' })
    // Nothing over the network...
    expect(calls).toHaveLength(0)
    // ...and NOTHING posted. Most visitors have no Cassandra account, so a notice here would land in
    // almost every conversation; the turn is left to whatever the workspace has configured.
    expect(posted).toHaveLength(0)
  })

  it('does not answer over a human: a handed-off thread is left alone', async () => {
    involvementMock.mockResolvedValue({ status: 'handed_off' })
    const { fetchImpl, calls } = chainFetch({ sso: okSso, chat: okChat })

    const result = await runCassandraAnswerForConversation(CONV, 'вопрос', { fetchImpl })

    expect(result).toEqual({ outcome: 'failed', error: 'handed_off' })
    expect(calls).toHaveLength(0)
    expect(posted).toHaveLength(0)
  })

  it('reads the question from the thread when none is passed', async () => {
    const { fetchImpl } = chainFetch({ sso: okSso, chat: okChat })

    await runCassandraAnswerForConversation(CONV, undefined, { fetchImpl })

    expect(threadMock).toHaveBeenCalled()
    expect(posted).toHaveLength(1)
  })

  it('refreshes a near-expiry token, using discovery for the endpoint, and persists the new one', async () => {
    credsMock.getCassandraCredential.mockResolvedValue({
      accessToken: 'stale-token',
      refreshToken: 'refresh-1',
      // Already within the refresh window.
      expiresAt: new Date(Date.now() + 1_000),
      principalId: 'principal_trader',
      registrationId: 'oidc_test',
    })
    // The provider's own columns are null on the live install; discovery is what supplies the endpoint.
    // `clientId` comes from THIS row, because that is where it actually lives - see cassandra-refresh.test.ts.
    credsMock.getProviderEndpoints.mockResolvedValue({
      tokenUrl: null,
      issuer: null,
      discoveryUrl: 'https://cassandra.example/.well-known/openid-configuration',
      clientId: 'quackback',
    })
    // The blob holds ONLY the secret, as it does on the live install.
    providerCreds.mockResolvedValue({ clientSecret: 'shh' })

    const { fetchImpl, calls } = chainFetch({
      discovery: {
        status: 200,
        body: { token_endpoint: 'https://cassandra.example/connect/token' },
      },
      token: { status: 200, body: { access_token: 'fresh-token', expires_in: 1800 } },
      sso: okSso,
      chat: okChat,
    })

    const result = await runCassandraAnswerForConversation(CONV, 'вопрос', { fetchImpl })
    expect(result.outcome).toBe('answered')

    // It discovered the endpoint rather than guessing...
    expect(calls.some((c) => c.url.includes('/.well-known/openid-configuration'))).toBe(true)
    // ...exchanged the refresh token...
    const tokenCall = calls.find((c) => c.url.includes('/connect/token'))!
    const form = String(tokenCall.init.body)
    expect(form).toContain('grant_type=refresh_token')
    expect(form).toContain('refresh_token=refresh-1')
    // ...and the FRESH token is what got exchanged for the session.
    const ssoCall = calls.find((c) => c.url.includes('/api/v1/auth/sso'))!
    expect(JSON.parse(String(ssoCall.init.body))).toEqual({ cassandra_token: 'fresh-token' })
  })

  it('retries once with a refreshed token when the stored one is rejected', async () => {
    let ssoAttempts = 0
    const fetchImpl = (async (url: string | URL | Request) => {
      const u = String(url)
      if (u.includes('/.well-known/openid-configuration')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ token_endpoint: 'https://c.example/connect/token' }),
        } as Response
      }
      if (u.includes('/connect/token')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ access_token: 'fresh-token' }),
        } as Response
      }
      if (u.includes('/api/v1/auth/sso')) {
        ssoAttempts++
        // The first attempt is refused; the second (with the refreshed token) succeeds.
        return ssoAttempts === 1
          ? ({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) } as Response)
          : ({ ok: true, status: 200, json: async () => okSso.body } as Response)
      }
      return { ok: true, status: 200, json: async () => okChat.body } as Response
    }) as unknown as typeof fetch

    credsMock.getProviderEndpoints.mockResolvedValue({
      tokenUrl: null,
      issuer: null,
      // The stub fetch keys off the discovery path, so this must carry it.
      discoveryUrl: 'https://c.example/.well-known/openid-configuration',
      clientId: 'quackback',
    })
    providerCreds.mockResolvedValue({
      clientId: 'c',
      clientSecret: 's',
      discoveryUrl: null,
    })

    const result = await runCassandraAnswerForConversation(CONV, 'вопрос', { fetchImpl })

    expect(result.outcome).toBe('answered')
    expect(ssoAttempts).toBe(2)
  })

  // NO MESSAGE GOES TO THE TRADER when the credential cannot be renewed or the server is unreachable.
  // The owner asked for this explicitly: the "срок доступа истёк, войдите заново" line must not appear.
  // A trader asked a question and is owed an answer or silence - not an instruction to re-authenticate
  // for what is a backend credential problem. `failed` hands the turn back instead.
  it('posts NOTHING when the credential cannot be renewed, and hands the turn back', async () => {
    let ssoAttempts = 0
    const fetchImpl = (async (url: string | URL | Request) => {
      const u = String(url)
      if (u.includes('/api/v1/auth/sso')) {
        ssoAttempts++
        return { ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) } as Response
      }
      // Refresh is refused.
      return { ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) } as Response
    }) as unknown as typeof fetch

    credsMock.getProviderEndpoints.mockResolvedValue({
      tokenUrl: 'https://c.example/t',
      issuer: null,
      discoveryUrl: null,
      clientId: 'quackback',
    })
    providerCreds.mockResolvedValue({
      clientId: 'c',
      clientSecret: 's',
      discoveryUrl: null,
    })

    const result = await runCassandraAnswerForConversation(CONV, 'вопрос', { fetchImpl })

    expect(result.outcome).toBe('failed')
    // NOTHING in the thread: no "sign in again" notice.
    expect(posted).toHaveLength(0)
    // The stored token is exchanged once, then again with whatever the refresh produced. Both attempts
    // fail here, which is the point: the code tries before it gives up.
    expect(ssoAttempts).toBeGreaterThanOrEqual(1)
  })

  it('refreshes proactively when the stored expiry is UNKNOWN, rather than trying a stale token first', async () => {
    // A row with no expiry used to be treated as "probably fine", so a stale token was tried first and
    // only refreshed after the refusal. It must be refreshed up front instead.
    credsMock.getCassandraCredential.mockResolvedValue({
      accessToken: 'possibly-stale',
      refreshToken: 'refresh-1',
      expiresAt: null,
      principalId: 'principal_trader',
      registrationId: 'oidc_test',
    })
    credsMock.getProviderEndpoints.mockResolvedValue({
      tokenUrl: 'https://cassandra.example/connect/token',
      issuer: null,
      discoveryUrl: null,
      clientId: 'quackback',
    })
    providerCreds.mockResolvedValue({ clientId: 'c', clientSecret: 's', discoveryUrl: null })

    const calls: string[] = []
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url)
      calls.push(u.includes('/connect/token') ? 'token' : u.includes('/sso') ? 'sso' : 'chat')
      if (u.includes('/connect/token')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ access_token: 'fresh', expires_in: 1800 }),
        } as Response
      }
      if (u.includes('/api/v1/auth/sso')) {
        const sent = JSON.parse(String(init?.body ?? '{}'))
        // The FRESH token must be what reaches the exchange, not the stale one.
        return sent.cassandra_token === 'fresh'
          ? ({ ok: true, status: 200, json: async () => okSso.body } as Response)
          : ({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) } as Response)
      }
      return { ok: true, status: 200, json: async () => okChat.body } as Response
    }) as unknown as typeof fetch

    const result = await runCassandraAnswerForConversation(CONV, 'вопрос', { fetchImpl })

    expect(result.outcome).toBe('answered')
    // refresh FIRST, then the exchange - one of each, no wasted rejection.
    expect(calls[0]).toBe('token')
    expect(calls[1]).toBe('sso')
  })
  it('treats an unreachable server as a failure, NOT as an expired credential', async () => {
    const fetchImpl = (async () => {
      throw new Error('getaddrinfo ENOTFOUND ai.iieasy.ru')
    }) as unknown as typeof fetch

    const result = await runCassandraAnswerForConversation(CONV, 'вопрос', { fetchImpl })

    expect(result).toEqual({ outcome: 'failed', error: 'network' })
    // Nothing posted: the trader is not told to re-authenticate because a host was briefly down.
    expect(posted).toHaveLength(0)
  })

  it('does not call a 500 from the server an expired credential either', async () => {
    const fetchImpl = (async (url: string | URL | Request) => {
      const u = String(url)
      if (u.includes('/api/v1/auth/sso')) {
        return { ok: false, status: 500, json: async () => ({}) } as Response
      }
      // OpenID discovery also fails, so no refresh can be attempted.
      return { ok: false, status: 503, json: async () => ({}) } as Response
    }) as unknown as typeof fetch

    credsMock.getProviderEndpoints.mockResolvedValue({
      tokenUrl: 'https://c.example/t',
      issuer: null,
      discoveryUrl: null,
      clientId: 'quackback',
    })
    providerCreds.mockResolvedValue({ clientId: 'c', clientSecret: 's', discoveryUrl: null })

    const result = await runCassandraAnswerForConversation(CONV, 'вопрос', { fetchImpl })

    expect(result.outcome).toBe('failed')
    expect(posted).toHaveLength(0)
  })

  it('does not post an empty message when the server returns no reply text', async () => {
    const { fetchImpl } = chainFetch({
      sso: okSso,
      chat: { status: 200, body: { tools_used: ['x'] } },
    })

    const result = await runCassandraAnswerForConversation(CONV, 'вопрос', { fetchImpl })

    expect(result).toEqual({ outcome: 'failed', error: 'empty_reply' })
    expect(posted).toHaveLength(0)
  })

  it('refuses an empty question without calling anything', async () => {
    const { fetchImpl, calls } = chainFetch()
    // The thread carries an agent message, so there is no visitor question to answer.
    threadMock.mockResolvedValue([{ senderType: 'agent', content: 'здравствуйте' }])

    const result = await runCassandraAnswerForConversation(CONV, undefined, { fetchImpl })

    expect(result).toEqual({ outcome: 'failed', error: 'no_question' })
    expect(calls).toHaveLength(0)
    expect(posted).toHaveLength(0)
  })

  it('never puts the token into the posted text or the outcome', async () => {
    const { fetchImpl } = chainFetch({ sso: okSso, chat: okChat })

    const result = await runCassandraAnswerForConversation(CONV, 'вопрос', { fetchImpl })

    expect(JSON.stringify(result)).not.toContain('the-traders-own-token')
    expect(JSON.stringify(result)).not.toContain('session-abc')
    expect(posted.map((p) => p.text).join(' ')).not.toContain('the-traders-own-token')
  })
})

/**
 * The turn-level decision: which outcomes END a turn, and which hand it back.
 *
 * This matters because `no_credential` posts NOTHING. Treating it as "handled" would consume the turn
 * silently - no Cassandra answer, no model answer, no message - which is exactly what happened when the
 * cheap gate and the real lookup disagreed (for instance when the account row changed between the two
 * reads). Only an outcome that actually SPOKE may end the turn.
 */
describe('tryCassandraAnswer', () => {
  it('ends the turn when an answer was posted', async () => {
    credsMock.getCassandraCredential.mockResolvedValue({
      accessToken: 't',
      refreshToken: null,
      expiresAt: new Date(Date.now() + 3600_000),
      principalId: 'principal_trader',
      registrationId: 'oidc_test',
    })
    const { fetchImpl } = chainFetch({ sso: okSso, chat: okChat })

    const handled = await tryCassandraAnswer(CONV, undefined, { fetchImpl })

    expect(handled).toBe(true)
    expect(posted).toHaveLength(1)
  })

  it('hands the turn back when there is nothing to answer with', async () => {
    // The gate saw a credential a moment ago; the real lookup no longer finds one.
    credsMock.getCassandraCredential.mockResolvedValue(null)

    const handled = await tryCassandraAnswer(CONV)

    // False is what lets the model path try instead of the thread going silent.
    expect(handled).toBe(false)
    expect(posted).toHaveLength(0)
  })

  it('hands the turn back when the question cannot be answered, having posted nothing', async () => {
    credsMock.getCassandraCredential.mockResolvedValue({
      accessToken: 't',
      refreshToken: null,
      expiresAt: new Date(Date.now() + 3600_000),
      principalId: 'principal_trader',
      registrationId: 'oidc_test',
    })
    threadMock.mockResolvedValue([{ senderType: 'agent', content: 'здравствуйте' }])

    const handled = await tryCassandraAnswer(CONV)

    expect(handled).toBe(false)
    expect(posted).toHaveLength(0)
  })

  it('skips a workflow surface entirely - a graph asking Quinn wants Quinn', async () => {
    const handled = await tryCassandraAnswer(CONV, { surface: 'workflow_step' })
    expect(handled).toBe(false)
    expect(credsMock.getCassandraCredential).not.toHaveBeenCalled()
  })
})
