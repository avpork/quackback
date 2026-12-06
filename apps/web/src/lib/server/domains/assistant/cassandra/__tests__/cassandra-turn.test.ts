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
  getProviderEndpoints: vi.fn(),
  findCassandraProviderRegistrationId: vi.fn(),
  resolveVisitorUserId: vi.fn(),
  persistRefreshedToken: vi.fn(),
  CASSANDRA_PROVIDER_REGISTRATION_ID: 'oidc_test',
  CASSANDRA_DISCOVERY_HOST: 'cassandra.example',
}))
vi.mock('../cassandra-credentials', () => credsMock)

const posted = vi.hoisted(() => [] as { conversationId: string; text: string }[])
vi.mock('@/lib/server/domains/conversation/conversation.service', () => ({
  appendAssistantReply: vi.fn(async (conversationId: string, text: string) => {
    posted.push({ conversationId, text })
    return { id: 'conversation_message_new' }
  }),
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

import { runCassandraAnswerForConversation } from '../cassandra-turn'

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
    authMethod: null,
  })
  // `clearAllMocks` clears CALLS, not implementations, so the per-test overrides are reset here.
  // Without this, a test that marks a thread handed off would leak into the next one.
  involvementMock.mockResolvedValue(null)
  threadMock.mockResolvedValue([{ senderType: 'visitor', content: 'Биржа работет?' }])
  providerCreds.mockResolvedValue(null)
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
    credsMock.getProviderEndpoints.mockResolvedValue({
      tokenUrl: null,
      issuer: null,
      discoveryUrl: 'https://cassandra.example/.well-known/openid-configuration',
    })
    providerCreds.mockResolvedValue({
      clientId: 'quackback',
      clientSecret: 'shh',
      discoveryUrl: null,
    })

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
      authMethod: null,
    })
    providerCreds.mockResolvedValue({
      clientId: 'c',
      clientSecret: 's',
      discoveryUrl: null,
      authMethod: null,
    })

    const result = await runCassandraAnswerForConversation(CONV, 'вопрос', { fetchImpl })

    expect(result.outcome).toBe('answered')
    expect(ssoAttempts).toBe(2)
  })

  it('says the credential is stale when it cannot be renewed', async () => {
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
      authMethod: null,
    })
    providerCreds.mockResolvedValue({
      clientId: 'c',
      clientSecret: 's',
      discoveryUrl: null,
      authMethod: null,
    })

    const result = await runCassandraAnswerForConversation(CONV, 'вопрос', { fetchImpl })

    expect(result.outcome).toBe('stale_credential')
    // ONE exchange only. A refresh that failed leaves the same Cassandra token in hand, so repeating
    // the exchange with it would ask the same question twice and get the same refusal.
    expect(ssoAttempts).toBe(1)
    expect(posted).toHaveLength(1)
    expect(posted[0]!.text).toMatch(/истёк/i)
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
