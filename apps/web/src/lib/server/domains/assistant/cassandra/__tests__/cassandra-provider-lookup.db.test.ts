/**
 * The provider lookup, against a real database - because the bug this test exists for was invisible to
 * a mock.
 *
 * WHAT WENT WRONG, and why only a DB test catches it. The lookup first matched
 * `like(discoveryUrl, '%cassandra.lite-invest.com%')`. That is a SUBSTRING match, and the live install
 * has a DISABLED provider at `test-cassandra.lite-invest.com` which also contains that text. With an
 * ordering added, the query deterministically picked the TEST provider, whose token for this trader was
 * three months stale. The visible result was a trader told their access had expired while a valid token
 * sat one row away. A mock returning a single row cannot express "two rows match, one is a trap", so the
 * assertion has to be made against rows.
 *
 * The tree here mirrors the live install: the real provider, a DISABLED one whose host contains the same
 * text, and an unrelated OIDC provider that must never be chosen.
 */
import { beforeEach, afterEach, afterAll, describe, expect, it, vi } from 'vitest'
import { createDbTestFixture, testDb } from '@/lib/server/__tests__/db-test-fixture'
import { identityProvider } from '@/lib/server/db'

vi.mock('@/lib/server/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/db')>()),
  db: (await import('@/lib/server/__tests__/db-test-fixture')).testDb,
}))

import { findCassandraProviderRegistrationId } from '../cassandra-credentials'

const fixture = await createDbTestFixture({
  probe: async (db) => {
    await db.select({ id: identityProvider.id }).from(identityProvider).limit(0)
  },
})

if (fixture.available) {
  // The fixture runs each case in a transaction that is always rolled back, so these rows never touch
  // the real table - which matters here, because inserting providers is exactly what this test does.
  beforeEach(() => fixture.begin())
  afterEach(() => fixture.rollback())
  afterAll(() => fixture.close())
}

const REAL = {
  registrationId: 'oidc_real0001',
  label: 'Cassandra',
  // `client_id` is NOT NULL on this table, so a fixture row must supply one.
  clientId: 'quackback',
  discoveryUrl: 'https://api-cassandra.lite-invest.com/.well-known/openid-configuration',
  enabled: true,
}
/** The trap: DISABLED, and its host CONTAINS `cassandra.lite-invest.com`. */
const TEST_PROVIDER = {
  registrationId: 'oidc_test0002',
  label: 'LiteInvest SSO (Test)',
  clientId: 'quackback',
  discoveryUrl: 'https://test-cassandra.lite-invest.com/.well-known/openid-configuration',
  enabled: false,
}
/** Unrelated, enabled, and its host does not contain the Cassandra text. */
const OTHER = {
  registrationId: 'oidc_other003',
  label: 'LiteInvest',
  clientId: 'quackback',
  discoveryUrl: 'https://lk.lite-invest.com/oidc/.well-known/openid-configuration',
  enabled: true,
}

/**
 * Insert providers one at a time, in an explicit order.
 *
 * Sequentially rather than as one array: the ordering-sensitive case below needs the TEST row created
 * LAST, since that is what made the original bug deterministic, and the insert order is part of the
 * setup. Each row is typed as the table's own insert shape so the branded columns line up.
 */
async function insertProviders(...rows: (typeof identityProvider.$inferInsert)[]): Promise<void> {
  for (const row of rows) {
    await testDb.insert(identityProvider).values(row)
  }
}

describe.skipIf(!fixture.available)('findCassandraProviderRegistrationId', () => {
  it('picks the real provider, not the disabled one whose host contains the same text', async () => {
    await insertProviders(REAL, TEST_PROVIDER, OTHER)

    expect(await findCassandraProviderRegistrationId()).toBe(REAL.registrationId)
  })

  it('still picks the real provider when the TEST row is the NEWEST', async () => {
    // The original bug was made deterministic by an ordering on creation time: the newest row won, and
    // the test provider sat later than the real one. Inserting it last reproduces exactly that.
    await insertProviders(REAL, OTHER, TEST_PROVIDER)

    expect(await findCassandraProviderRegistrationId()).toBe(REAL.registrationId)
  })

  it('never returns a disabled provider, even as the only near match', async () => {
    await insertProviders(TEST_PROVIDER, OTHER)

    // No enabled Cassandra provider exists, so the answer is null and the caller uses its constant -
    // rather than quietly answering with a disabled provider's dead tokens.
    expect(await findCassandraProviderRegistrationId()).toBeNull()
  })
})
