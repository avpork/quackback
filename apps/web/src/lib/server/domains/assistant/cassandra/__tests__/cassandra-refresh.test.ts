/**
 * Token refresh reads the client id and the secret from their OWN sources - the bug that disabled
 * refresh entirely, pinned so it cannot come back.
 *
 * MEASURED ON THE LIVE INSTALL:
 *
 *     keys in the encrypted blob (platform_credentials, key auth_<registrationId>): [ "clientSecret" ]
 *     identity_provider.client_id: "quackback"        <- a COLUMN, not part of the blob
 *
 * `getIdentityProviderCredentials` returns exactly what the blob holds, and its own docblock says so:
 * callers that need a definitive `clientId` "should prefer the `identity_provider` columns and use this
 * only for `clientSecret`".
 *
 * The first version of `renew()` read BOTH from that function and guarded with
 * `if (!provider?.clientId || !provider.clientSecret)`. The client id was therefore always undefined,
 * every refresh was abandoned, and the person saw a stale credential that could never be renewed:
 *
 *     [warn] cassandra-turn: no client secret stored for the Cassandra provider
 *     [info] cassandra-auth: cassandra sso token rejected {"status": 401}
 *
 * WHY A SEPARATE FILE. It needs the same mocks as the sibling test, which is already at the 400-line lint
 * ceiling. Splitting by SCENARIO - the answer path there, credential sourcing here - keeps both readable
 * and under the limit.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConversationId } from '@quackback/ids'

const CONV = 'conversation_1' as ConversationId

const credsMock = vi.hoisted(() => ({
  getCassandraCredential: vi.fn(),
  hasCassandraCredential: vi.fn(async () => true),
  getProviderEndpoints: vi.fn(),
  findCassandraProviderRegistrationId: vi.fn(),
  resolveVisitorUserId: vi.fn(),
  persistRefreshedToken: vi.fn(),
  CASSANDRA_PROVIDER_REGISTRATION_ID: 'oidc_test',
  CASSANDRA_DISCOVERY_PREFIX: 'https://cassandra.example/',
}))
vi.mock('../cassandra-credentials', () => credsMock)

const posted = vi.hoisted(() => [] as { conversationId: string; text: string }[])
vi.mock('@/lib/server/domains/conversation/conversation.service', () => ({
  appendAssistantReply: vi.fn(async (conversationId: string, text: string) => {
    posted.push({ conversationId, text })
    return { id: 'conversation_message_new' }
  }),
}))

// The reply budget the answered path spends from; mocked because both halves hit
// the database (a conversation column and a settings row) and these tests are about
// the token-refresh chain.
//
// The specifier is the `@/` ALIAS, matching what the module under test imports. A
// relative path here would resolve against THIS file's directory, not the module's.
const budgetMock = vi.hoisted(() => ({
  hasAiRepliesLeft: vi.fn(async () => true),
  spendAiReplyAndMaybeHandOff: vi.fn(async () => ({ used: 1, limit: 3, exhausted: false })),
}))
vi.mock('@/lib/server/domains/conversation/conversation-ai.budget', () => budgetMock)
vi.mock('@/lib/server/domains/conversation/conversation-ai.spend', () => ({
  spendAiReplyAndMaybeHandOff: budgetMock.spendAiReplyAndMaybeHandOff,
}))

vi.mock('../../assistant.principal', () => ({
  ensureAssistantPrincipal: vi.fn(async () => ({ id: 'principal_quinn', displayName: 'Quinn' })),
}))
vi.mock('../../assistant.involvement', () => ({
  getLatestInvolvement: vi.fn(async () => null),
}))
vi.mock('../../assistant.thread', () => ({
  loadConversationThread: vi.fn(async () => [{ senderType: 'visitor', content: 'Биржа работет?' }]),
}))

/** The blob, exactly as measured: the secret and nothing else. */
const providerCreds = vi.hoisted(() => vi.fn())
vi.mock('@/lib/server/domains/settings/identity-providers.service', () => ({
  getIdentityProviderCredentials: providerCreds,
}))

vi.mock('@/lib/server/logger', () => {
  const child: Record<string, unknown> = {}
  child.child = () => child
  child.info = vi.fn()
  child.warn = vi.fn()
  child.error = vi.fn()
  return { logger: child }
})

import { runCassandraAnswerForConversation } from '../cassandra-turn'

const okSso = {
  status: 200,
  body: { session_token: 'session-abc', user: { email: 'trader@example.com' }, accounts: [] },
}
const okChat = {
  status: 200,
  body: { reply: 'Андрей, торги идут.', tools_used: ['get_exchange_time'] },
}

beforeEach(() => {
  vi.clearAllMocks()
  posted.length = 0
  // A stale credential WITH a refresh token, so `renew` runs before the exchange.
  credsMock.getCassandraCredential.mockResolvedValue({
    accessToken: 'stale-token',
    refreshToken: 'refresh-1',
    expiresAt: new Date(Date.now() - 60_000),
    principalId: 'principal_trader',
    registrationId: 'oidc_test',
  })
})

describe('renew sources the client id and the secret correctly', () => {
  it('refreshes with the id from the provider ROW and the secret from the BLOB', async () => {
    // The id lives HERE, on the row.
    credsMock.getProviderEndpoints.mockResolvedValue({
      tokenUrl: 'https://cassandra.example/connect/token',
      issuer: null,
      discoveryUrl: null,
      clientId: 'quackback-from-the-row',
    })
    // The blob shape the live install actually has: the secret, and NO client id.
    providerCreds.mockResolvedValue({ clientSecret: 'the-secret' })

    let sentForm = ''
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url)
      if (u.includes('/connect/token')) {
        sentForm = String(init?.body ?? '')
        return {
          ok: true,
          status: 200,
          json: async () => ({ access_token: 'fresh', expires_in: 1800 }),
        } as Response
      }
      if (u.includes('/api/v1/auth/sso')) {
        return { ok: true, status: 200, json: async () => okSso.body } as Response
      }
      return { ok: true, status: 200, json: async () => okChat.body } as Response
    }) as unknown as typeof fetch

    const result = await runCassandraAnswerForConversation(CONV, 'вопрос', { fetchImpl })

    expect(result.outcome).toBe('answered')
    // The refresh really happened, carrying each value from its own source.
    expect(sentForm).toContain('client_id=quackback-from-the-row')
    expect(sentForm).toContain('client_secret=the-secret')
  })

  it('gives up without throwing when the row carries no client id', async () => {
    credsMock.getProviderEndpoints.mockResolvedValue({
      tokenUrl: 'https://cassandra.example/connect/token',
      issuer: null,
      discoveryUrl: null,
      clientId: null,
    })
    providerCreds.mockResolvedValue({ clientSecret: 's' })

    const fetchImpl = (async (url: string | URL | Request) => {
      const u = String(url)
      if (u.includes('/api/v1/auth/sso')) {
        return { ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) } as Response
      }
      return { ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) } as Response
    }) as unknown as typeof fetch

    const result = await runCassandraAnswerForConversation(CONV, 'вопрос', { fetchImpl })

    // No id means no refresh is possible: the turn reports failure and posts nothing to the thread.
    expect(result.outcome).toBe('failed')
    expect(posted).toHaveLength(0)
  })
})
