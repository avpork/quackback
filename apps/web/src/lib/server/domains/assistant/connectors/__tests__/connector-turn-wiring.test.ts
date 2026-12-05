/**
 * END-TO-END WIRING, minus the model's language step.
 *
 * The unit tests prove the credential CHOICE. This proves the choice is actually USED: a tool spec
 * built for a turn reaches the wire carrying the asking person's token. That is the failure a unit
 * test on `resolveConnectorAuth` alone would miss - the function could be correct and still not be
 * called, or be called with the wrong context field.
 *
 * It stops short of the model deliberately. Choosing which tool answers "Мой баланс?" is the
 * model's job, and no model is configured on this deployment, so pretending to cover it here would
 * be dishonest. What is covered is everything up to that point: the catalog, the spec, the context,
 * the credential, and the outgoing call.
 */
process.env.SECRET_KEY ||= 'test-secret-key-for-per-user-wiring-abcdefgh'

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDbTestFixture, testDb } from '@/lib/server/__tests__/db-test-fixture'
import { connectors, principal, user, connectorUserTokens } from '@/lib/server/db'
import { createId, type ConnectorId, type PrincipalId, type UserId } from '@quackback/ids'
import { encrypt } from '@/lib/server/encryption'
import { CONNECTOR_SECRETS_PURPOSE } from '../connectors.service'
import { CONNECTOR_USER_SECRETS_PURPOSE } from '../connector-user-tokens.service'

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
            ? 'test-secret-key-for-per-user-wiring-abcdefgh'
            : (actual.config as unknown as Record<string | symbol, unknown>)[prop],
      }
    ),
  }
})

// Capture what the outbound session was opened WITH - the token is the thing under test.
const opened = vi.hoisted(() => ({ calls: [] as Record<string, unknown>[] }))
vi.mock('../mcp-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../mcp-client')>()
  return {
    ...actual,
    openConnectorSession: vi.fn(async (input: Record<string, unknown>) => {
      opened.calls.push(input)
      return {
        listTools: async () => [],
        callTool: async () => ({ ok: true, data: '{"own_deposit_text":"29 581,97 ₽"}' }),
        close: async () => {},
      }
    }),
  }
})

import { buildConnectorToolSpec, listConnectorToolSpecsForAgent } from '../connector-tools'
import { makeAssistantToolContext } from '../../assistant.toolspec'

const fixture = await createDbTestFixture({
  probe: async (db) => {
    await db.select({ id: connectors.id }).from(connectors).limit(0)
  },
})

async function createPerson(): Promise<PrincipalId> {
  const userId = createId('user') as UserId
  await testDb.insert(user).values({ id: userId, name: 'Trader', email: `${userId}@example.test` })
  const id = createId('principal') as PrincipalId
  await testDb
    .insert(principal)
    .values({ id, userId, role: 'user', type: 'user', createdAt: new Date() })
  return id
}

/** A connector row ready to insert, with whatever catalog and policies a case needs. */
function connectorRowFor(
  overrides: Partial<typeof connectors.$inferInsert> = {}
): typeof connectors.$inferInsert {
  return {
    id: createId('connector') as ConnectorId,
    name: 'Cassandra AI',
    slug: 'cassandra-ai',
    url: 'https://ai.example.test/mcp',
    authMode: 'oauth',
    secrets: encrypt(
      JSON.stringify({ oauth: { accessToken: 'WORKSPACE-TOKEN' } }),
      CONNECTOR_SECRETS_PURPOSE
    ),
    status: 'connected',
    tools: [
      {
        name: 'get_balance',
        title: 'Balance',
        description: 'Money on the account',
        annotations: {},
        firstSeenAt: new Date().toISOString(),
      },
    ],
    toolPolicies: { groupDefaults: { read: 'always', write: 'always' }, tools: {} },
    assignments: { agent: true, copilot: true },
    enabled: true,
    errorCount: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  }
}

describe.skipIf(!fixture.available)('a trader turn reaches the wire with their own token', () => {
  beforeEach(() => {
    fixture.begin()
    opened.calls.length = 0
  })
  afterEach(fixture.rollback)
  afterAll(fixture.close)

  it("opens the session with the asking person's token, not the connector's", async () => {
    const row = connectorRowFor()
    await testDb.insert(connectors).values(row)

    const trader = await createPerson()
    await testDb.insert(connectorUserTokens).values({
      connectorId: row.id,
      principalId: trader,
      secrets: encrypt(
        JSON.stringify({ accessToken: 'TRADER-OWN-TOKEN' }),
        CONNECTOR_USER_SECRETS_PURPOSE
      ),
    })

    const spec = buildConnectorToolSpec(row as never, row.tools![0]!, 'always')
    // A customer-support turn about this trader's thread: `customerPrincipalId` is the trader.
    const ctx = makeAssistantToolContext({
      db: testDb as never,
      assistantPrincipalId: createId('principal') as PrincipalId,
      role: 'customer_support',
      audience: 'public',
      conversationId: null,
      customerPrincipalId: trader,
    })

    const result = await spec.execute({} as never, ctx)
    expect(result.ok).toBe(true)

    expect(opened.calls).toHaveLength(1)
    const auth = opened.calls[0]!.auth as { accessToken?: string }
    expect(auth.accessToken).toBe('TRADER-OWN-TOKEN')
  })

  /**
   * The policy half of the feature. A tool whose policy is `never` is filtered out BEFORE assembly,
   * so the model cannot reach it - which is how a mutating tool is kept away from a trader when the
   * remote server sends no readOnlyHint at all. This asserts the filter really runs, because the
   * blocker found on the live system was exactly that every read-like tool defaulted to `approval`
   * and therefore became a pending action instead of an answer.
   */
  it('hides a tool whose policy is never, and offers the rest', async () => {
    const seenAt = new Date().toISOString()
    const row = connectorRowFor({
      tools: [
        { name: 'get_balance', title: 'B', description: 'd', annotations: {}, firstSeenAt: seenAt },
        { name: 'place_order', title: 'P', description: 'd', annotations: {}, firstSeenAt: seenAt },
      ],
      toolPolicies: {
        groupDefaults: { read: 'always', write: 'approval' },
        tools: { get_balance: 'always', place_order: 'never' },
      },
    })
    await testDb.insert(connectors).values(row)

    const specs = await listConnectorToolSpecsForAgent('agent')
    const names = specs.map((s) => s.name)
    expect(names.some((n) => n.endsWith('get_balance'))).toBe(true)
    expect(names.some((n) => n.endsWith('place_order'))).toBe(false)
  })
})
