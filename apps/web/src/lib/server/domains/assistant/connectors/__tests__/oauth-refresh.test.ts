process.env.SECRET_KEY ||= 'test-secret-key-for-connector-oauth-abcdefgh'

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDbTestFixture, testDb } from '@/lib/server/__tests__/db-test-fixture'
import { connectors } from '@/lib/server/db'
import { createId } from '@quackback/ids'
import { encrypt } from '@/lib/server/encryption'
import { CONNECTOR_SECRETS_PURPOSE } from '../connectors.service'

vi.mock('@/lib/server/content/ssrf-guard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server/content/ssrf-guard')>()
  return { ...actual, safePinnedFetch: vi.fn() }
})

vi.mock('@/lib/server/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/db')>()),
  db: (await import('@/lib/server/__tests__/db-test-fixture')).testDb,
}))

vi.mock('@/lib/server/config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server/config')>()
  return {
    ...actual,
    config: new Proxy(
      {},
      {
        get: (_t, prop) =>
          prop === 'secretKey'
            ? 'test-secret-key-for-connector-oauth-abcdefgh'
            : (actual.config as unknown as Record<string | symbol, unknown>)[prop],
      }
    ),
  }
})

import { safePinnedFetch } from '@/lib/server/content/ssrf-guard'
import { getValidConnectorAccessToken } from '../oauth-provider'
import type { ConnectorRow } from '../connectors.service'

const fixture = await createDbTestFixture({
  probe: async (db) => {
    await db.select({ id: connectors.id }).from(connectors).limit(0)
  },
})

function row(overrides: Partial<ConnectorRow> = {}): ConnectorRow {
  const expiresAt = new Date(Date.now() + 60_000).toISOString()
  return {
    id: createId('connector'),
    name: 'Acme',
    slug: 'acme',
    url: 'https://example.test/mcp',
    authMode: 'oauth',
    secrets: encrypt(
      JSON.stringify({
        oauth: {
          accessToken: 'old-token',
          refreshToken: 'refresh-me',
          expiresAt,
          tokenEndpoint: 'https://example.test/oauth/token',
        },
      }),
      CONNECTOR_SECRETS_PURPOSE
    ),
    status: 'connected',
    tools: [],
    toolPolicies: { groupDefaults: { read: 'always', write: 'approval' }, tools: {} },
    assignments: { agent: false, copilot: false },
    enabled: true,
    lastSyncedAt: null,
    lastCallAt: null,
    lastError: null,
    lastErrorAt: null,
    errorCount: 0,
    createdByPrincipalId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  }
}

describe.skipIf(!fixture.available)('getValidConnectorAccessToken', () => {
  beforeEach(fixture.begin)
  afterEach(fixture.rollback)
  afterAll(fixture.close)

  it('returns the stored token when it is still inside the buffer', async () => {
    const token = await getValidConnectorAccessToken(
      row({
        secrets: encrypt(
          JSON.stringify({
            oauth: {
              accessToken: 'fresh',
              refreshToken: 'r',
              expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
              tokenEndpoint: 'https://example.test/oauth/token',
            },
          }),
          CONNECTOR_SECRETS_PURPOSE
        ),
      }),
      testDb
    )
    expect(token).toBe('fresh')
    expect(safePinnedFetch).not.toHaveBeenCalled()
  })

  it('marks the connector as needing attention when refresh fails', async () => {
    vi.mocked(safePinnedFetch).mockResolvedValue(new Response('nope', { status: 401 }))
    const existing = row()
    await testDb.insert(connectors).values({
      ...existing,
    })
    const token = await getValidConnectorAccessToken(existing, testDb)
    expect(token).toBe('old-token')
    const [updated] = await testDb.select().from(connectors)
    expect(updated.status).toBe('error')
    expect(updated.lastError).toBe('Authorization expired')
  })

  /**
   * A connector connected by an earlier build carries an EXPIRED access token and no
   * `tokenEndpoint`, because that field used to be read but never written. The old guard then
   * returned the dead token for ever instead of renewing it, so the connector answered 401
   * permanently while looking perfectly healthy - the failure this repair exists for.
   */
  it('rediscovers the token endpoint instead of reusing an expired token', async () => {
    const expired = new Date(Date.now() - 60_000).toISOString()
    const existing = row({
      secrets: encrypt(
        JSON.stringify({
          oauth: {
            accessToken: 'expired',
            refreshToken: 'refresh-me',
            expiresAt: expired,
            // No tokenEndpoint: the shape an earlier build persisted.
          },
        }),
        CONNECTOR_SECRETS_PURPOSE
      ),
    })
    await testDb.insert(connectors).values({ ...existing })

    // Discovery answers the metadata document; the refresh then answers new tokens. The metadata
    // carries every field the SDK's schema requires (issuer, both endpoints, response_types),
    // because a partial document is rejected and the test would then pass for the wrong reason.
    vi.mocked(safePinnedFetch).mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.includes('well-known')) {
        return new Response(
          JSON.stringify({
            issuer: 'https://example.test',
            authorization_endpoint: 'https://example.test/oauth/authorize',
            token_endpoint: 'https://example.test/oauth/token',
            response_types_supported: ['code'],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }
      return new Response(
        JSON.stringify({ access_token: 'renewed', refresh_token: 'r2', expires_in: 3600 }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    })

    const token = await getValidConnectorAccessToken(existing, testDb)
    expect(token).toBe('renewed')
  })
})
