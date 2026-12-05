/**
 * WHOSE token a trader's turn runs with.
 *
 * This is the feature. The remote MCP server answers about the person the bearer token names -
 * its `get_balance` takes no arguments at all - so choosing the wrong credential shows one trader
 * another trader's account. A live end-to-end run cannot prove the choice (it needs a model, a real
 * server and a real account), but the choice itself is a pure decision over two rows, and that is
 * what these tests pin down.
 *
 * The fallback is tested as carefully as the happy path: every connector that exists today was
 * authorized before per-person tokens were possible, and breaking them would have been the easy
 * mistake.
 */
process.env.SECRET_KEY ||= 'test-secret-key-for-per-user-tokens-abcdefgh'

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDbTestFixture, testDb } from '@/lib/server/__tests__/db-test-fixture'
import { connectors, principal, user } from '@/lib/server/db'
import { createId, type PrincipalId, type UserId } from '@quackback/ids'
import { encrypt } from '@/lib/server/encryption'
import { CONNECTOR_SECRETS_PURPOSE, type ConnectorRow } from '../connectors.service'
import { CONNECTOR_USER_SECRETS_PURPOSE } from '../connector-user-tokens.service'
import { connectorUserTokens } from '@/lib/server/db'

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
            ? 'test-secret-key-for-per-user-tokens-abcdefgh'
            : (actual.config as unknown as Record<string | symbol, unknown>)[prop],
      }
    ),
  }
})

// The outbound call is not what is under test; the credential selection is.
vi.mock('../mcp-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../mcp-client')>()
  return { ...actual, openConnectorSession: vi.fn() }
})

import { resolveConnectorAuth } from '../connector-tools'
import { openConnectorSession } from '../mcp-client'

const fixture = await createDbTestFixture({
  probe: async (db) => {
    await db.select({ id: connectors.id }).from(connectors).limit(0)
  },
})

const WORKSPACE_TOKEN = 'workspace-level-token'
const PERSONAL_TOKEN = 'this-persons-own-token'

/**
 * A person, with the two rows the schema actually requires.
 *
 * `connector_user_tokens` has a real foreign key to `principal`, and `principal` in turn has one to
 * `user`, so all three levels must exist before an authorization can be written. Inserting them in
 * order is not incidental - it is what the schema enforces, and skipping a level is exactly how the
 * first attempt at this test failed.
 */
async function createPerson(role: 'user' | 'admin' | 'member' = 'user'): Promise<PrincipalId> {
  const userId = createId('user') as UserId
  await testDb.insert(user).values({
    id: userId,
    name: 'Test Person',
    email: `${userId}@example.test`,
  })
  const id = createId('principal') as PrincipalId
  await testDb.insert(principal).values({
    id,
    userId,
    role,
    type: 'user',
    createdAt: new Date(),
  })
  return id
}

function connectorRow(overrides: Partial<ConnectorRow> = {}): ConnectorRow {
  return {
    id: createId('connector'),
    name: 'Cassandra AI',
    slug: 'cassandra-ai',
    url: 'https://ai.example.test/mcp',
    authMode: 'oauth',
    secrets: encrypt(
      JSON.stringify({ oauth: { accessToken: WORKSPACE_TOKEN } }),
      CONNECTOR_SECRETS_PURPOSE
    ),
    status: 'connected',
    tools: [],
    toolPolicies: { groupDefaults: { read: 'always', write: 'approval' }, tools: {} },
    assignments: { agent: true, copilot: true },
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

describe.skipIf(!fixture.available)('resolveConnectorAuth', () => {
  beforeEach(fixture.begin)
  afterEach(fixture.rollback)
  afterAll(fixture.close)

  it("uses the asking person's own token when they have authorized", async () => {
    const row = connectorRow()
    await testDb.insert(connectors).values(row)
    const principalId = await createPerson()
    await testDb.insert(connectorUserTokens).values({
      connectorId: row.id,
      principalId,
      secrets: encrypt(
        JSON.stringify({ accessToken: PERSONAL_TOKEN }),
        CONNECTOR_USER_SECRETS_PURPOSE
      ),
    })

    const { token } = await resolveConnectorAuth({ row, askingPrincipalId: principalId })
    expect(token).toBe(PERSONAL_TOKEN)
  })

  /**
   * The case that protects every existing deployment: a connector authorized before per-person
   * tokens existed, consulted by someone who has not authorized. Nobody has a personal row here, so
   * the connector is not per-person and it must keep working exactly as it did.
   *
   * Contrast with `refuses the connector grant ...` below: that case has a personal row present,
   * which is what makes the fallback unsafe there and safe here.
   */
  it('falls back to the connector token when the connector is not per-person', async () => {
    const row = connectorRow()
    await testDb.insert(connectors).values(row)
    const stranger = await createPerson()

    const { token, refusal } = await resolveConnectorAuth({ row, askingPrincipalId: stranger })
    expect(refusal).toBeUndefined()
    expect(token).toBe(WORKSPACE_TOKEN)
  })

  /**
   * Same rule from the no-person angle: with nobody connected personally the connector is not
   * per-person either, so its grant is still the credential.
   */
  it('falls back to the connector token when there is no asking person at all', async () => {
    const row = connectorRow()
    await testDb.insert(connectors).values(row)

    const { token } = await resolveConnectorAuth({ row, askingPrincipalId: null })
    expect(token).toBe(WORKSPACE_TOKEN)
  })

  /**
   * Two people, one connector: each must get their own. This is the property the whole change
   * exists for, and it fails loudly if the token is ever cached per connector rather than per pair.
   */
  it('gives two different people two different tokens', async () => {
    const row = connectorRow()
    await testDb.insert(connectors).values(row)
    const alice = await createPerson()
    const bob = await createPerson()
    await testDb.insert(connectorUserTokens).values([
      {
        connectorId: row.id,
        principalId: alice,
        secrets: encrypt(
          JSON.stringify({ accessToken: 'alice-token' }),
          CONNECTOR_USER_SECRETS_PURPOSE
        ),
      },
      {
        connectorId: row.id,
        principalId: bob,
        secrets: encrypt(
          JSON.stringify({ accessToken: 'bob-token' }),
          CONNECTOR_USER_SECRETS_PURPOSE
        ),
      },
    ])

    const within = await resolveConnectorAuth({ row, askingPrincipalId: alice })
    const second = await resolveConnectorAuth({ row, askingPrincipalId: bob })
    expect(within.token).toBe('alice-token')
    expect(second.token).toBe('bob-token')
  })

  /**
   * THE DISCLOSURE CASE. Measured on the live stand: the connector's own stored token describes
   * whoever connected it (there, `mail@avp-i.ru`). So on a connector that IS per-person, handing
   * that grant to someone who has not connected would answer their balance question with the
   * OWNER's account and present it as theirs.
   *
   * The refusal is the point of the test: returning the workspace token here would be a
   * cross-account leak that looks like a working feature.
   */
  it('refuses the connector grant for an unconnected person on a per-person connector', async () => {
    const row = connectorRow()
    await testDb.insert(connectors).values(row)
    // Somebody else has connected, which is what makes this connector per-person.
    const connected = await createPerson()
    await testDb.insert(connectorUserTokens).values({
      connectorId: row.id,
      principalId: connected,
      secrets: encrypt(
        JSON.stringify({ accessToken: 'someone-elses-token' }),
        CONNECTOR_USER_SECRETS_PURPOSE
      ),
    })
    const stranger = await createPerson()

    const { token, refusal } = await resolveConnectorAuth({ row, askingPrincipalId: stranger })
    expect(refusal).toBe('not-connected')
    expect(token).toBeNull()
  })

  /**
   * The other half of the same rule, and the reason it is a rule about the CONNECTOR rather than
   * about people: a connector nobody has connected personally keeps its old behaviour. Without
   * this, the refusal above would have broken every pre-existing connector.
   */
  it('still uses the connector grant when NOBODY is connected personally', async () => {
    const row = connectorRow()
    await testDb.insert(connectors).values(row)
    const stranger = await createPerson()

    const { token, refusal } = await resolveConnectorAuth({ row, askingPrincipalId: stranger })
    expect(refusal).toBeUndefined()
    expect(token).toBe(WORKSPACE_TOKEN)
  })

  it('attaches no OAuth provider to a connector that needs no credentials', async () => {
    const row = connectorRow({ authMode: 'none', secrets: null })
    await testDb.insert(connectors).values(row)

    const { token, authProvider } = await resolveConnectorAuth({ row, askingPrincipalId: null })
    expect(token).toBeNull()
    expect(authProvider).toBeUndefined()
    expect(openConnectorSession).not.toHaveBeenCalled()
  })
})
