/**
 * Where the assistant gets the trader's Cassandra credential - from the sign-in Quackback already did.
 *
 * THE INSIGHT THIS FILE ENCODES. A trader who signs in to Quackback through the Cassandra OIDC provider
 * has ALREADY given Quackback their api-cassandra access token. It sits in `account.access_token`
 * because that is where the auth library puts every provider's tokens. Measured on the live stand:
 * 62 people had rows for provider `oidc_zl2dzmxg`, each with an `access_token` whose claims are
 * `iss: https://cassandra.lite-invest.com`, `aud: liteinvest.cassandra.api` - the very token the
 * assistant chain needs.
 *
 * So there is nothing for a trader to type a second time, and Quackback stores no password: it already
 * holds a revocable token that the identity provider issued.
 *
 * TWO THINGS THIS FILE DOES NOT DO.
 *  - It never returns the token to a caller outside the server. `getAccessToken` is server-only, and a
 *    token never appears in a log line, an error message, or a client payload.
 *  - It does not decide who the person is. The principal comes from the conversation, which is the
 *    only trustworthy source; a caller-supplied principal id is never accepted.
 */
import { db, account, principal, conversations, and, eq, desc, like } from '@/lib/server/db'
import { logger } from '@/lib/server/logger'
import type { ConversationId, PrincipalId, UserId } from '@quackback/ids'

const log = logger.child({ component: 'cassandra-credentials' })

/**
 * The Cassandra OIDC provider, by its `identity_provider.registration_id` on this workspace.
 *
 * This one string is deployment-specific: it is generated when an admin adds the provider. A wrong
 * value fails loudly (no token found) rather than silently answering about nobody, and
 * `findCassandraProviderRegistrationId` below can locate it without hardcoding.
 */
export const CASSANDRA_PROVIDER_REGISTRATION_ID = 'oidc_zl2dzmxg'

/**
 * The Cassandra provider's discovery URL prefix.
 *
 * MATCHED AS AN ANCHORED PREFIX, NOT AS A SUBSTRING, and that distinction is a bug I shipped and then
 * found in the live data. The install has THREE providers:
 *
 *   oidc_zl2dzmxg  Cassandra              enabled  https://api-cassandra.lite-invest.com/...
 *   oidc_8egfew5d  LiteInvest SSO (Test)  DISABLED https://test-cassandra.lite-invest.com/...
 *   oidc_qhvu0101  LiteInvest             enabled  https://lk.lite-invest.com/...
 *
 * A substring match on `cassandra.lite-invest.com` also matched `test-cassandra.lite-invest.com`, and
 * once an ordering was added it deterministically chose the TEST provider - whose token for this trader
 * was three months stale. The visible result: a trader told their access had expired while a valid
 * token sat one row away. Anchoring on the scheme and host, and requiring `enabled`, makes that
 * impossible.
 *
 * The provider is matched on the discovery URL rather than on `issuer` because the live row's `issuer`
 * column is NULL while `discovery_url` is set. The tokens themselves carry
 * `iss: https://cassandra.lite-invest.com`; that value lives inside a JWT, not in our configuration.
 */
export const CASSANDRA_DISCOVERY_PREFIX = 'https://api-cassandra.lite-invest.com/'

export interface CassandraCredential {
  /** The person's api-cassandra access token. Server-only; never logged, never sent to a client. */
  accessToken: string
  refreshToken: string | null
  /** When the access token stops working, if the provider told us. */
  expiresAt: Date | null
  /** The `principal` this credential belongs to - the person asking, not the assistant. */
  principalId: PrincipalId
  /** The provider registration the token came from, so a refresh can read the matching secret. */
  registrationId: string
}

/**
 * Which conversation belongs to which person.
 *
 * `conversations.visitor_principal_id` -> `principal.id` -> `principal.user_id` -> `user.id`.
 * `principal.user_id` is nullable (service principals have none), so an anonymous visitor resolves to
 * no user and therefore no credential - which is the correct answer, not an error.
 */
export async function resolveVisitorUserId(
  conversationId: ConversationId
): Promise<{ principalId: PrincipalId; userId: UserId | null } | null> {
  const [row] = await db
    .select({
      principalId: conversations.visitorPrincipalId,
      userId: principal.userId,
    })
    .from(conversations)
    .innerJoin(principal, eq(principal.id, conversations.visitorPrincipalId))
    .where(eq(conversations.id, conversationId))
    .limit(1)
  if (!row) return null
  return { principalId: row.principalId, userId: row.userId ?? null }
}

/**
 * The Cassandra provider's registration id, discovered from the workspace's own configuration.
 *
 * WHY NOT MATCH ON `issuer`. Measured on the live stand, the provider row carries `discovery_url`
 * ONLY - its `issuer` column is NULL. An earlier version of this compared `issuer` and would therefore
 * never have matched, silently falling back to the constant every time. So discovery is matched here,
 * which is the column that actually holds the address.
 *
 * Reading the id beats hardcoding: an admin who removes and re-adds the provider gets a NEW
 * registration id, and a constant would then point at a row with no tokens. The constant remains the
 * last resort, for an install whose row predates or omits the discovery URL.
 */
export async function findCassandraProviderRegistrationId(): Promise<string | null> {
  const { identityProvider } = await import('@/lib/server/db')
  const [row] = await db
    .select({ registrationId: identityProvider.registrationId })
    .from(identityProvider)
    .where(
      and(
        // ANCHORED, so `test-cassandra...` cannot match. See CASSANDRA_DISCOVERY_PREFIX.
        like(identityProvider.discoveryUrl, `${CASSANDRA_DISCOVERY_PREFIX}%`),
        // An administrator who disabled the provider means it must not be used, so a disabled row can
        // never supply a token - however its URL reads.
        eq(identityProvider.enabled, true)
      )
    )
    // Deterministic, because the same lookup is made twice per turn (the cheap gate, then the real
    // read). Without an ordering, two matching rows could differ between the two reads, and they would
    // then disagree about whether a credential exists - which is how a message could go unanswered.
    .orderBy(desc(identityProvider.createdAt))
    .limit(1)
  return row?.registrationId ?? null
}

/**
 * The person's stored Cassandra token, or null when they have none.
 *
 * Returns null - never throws - for every "this person simply has no credential" case: no user behind
 * the visitor, no Cassandra sign-in, no token on the row. The caller turns that into a message to the
 * person rather than a failure, because a trader who never signed in through Cassandra is an ordinary
 * situation, not a fault.
 *
 * `orderBy: desc(createdAt)` mirrors the house idiom: there is no unique constraint on
 * (user_id, provider_id), and a duplicate row would otherwise make the chosen token arbitrary.
 */
export async function getCassandraCredential(
  conversationId: ConversationId
): Promise<CassandraCredential | null> {
  const visitor = await resolveVisitorUserId(conversationId)
  if (!visitor?.userId) return null

  const registrationId =
    (await findCassandraProviderRegistrationId()) ?? CASSANDRA_PROVIDER_REGISTRATION_ID

  const [row] = await db
    .select({
      accessToken: account.accessToken,
      refreshToken: account.refreshToken,
      expiresAt: account.accessTokenExpiresAt,
    })
    .from(account)
    .where(and(eq(account.userId, visitor.userId), eq(account.providerId, registrationId)))
    .orderBy(desc(account.createdAt))
    .limit(1)

  if (!row?.accessToken) return null

  return {
    accessToken: row.accessToken,
    refreshToken: row.refreshToken ?? null,
    expiresAt: row.expiresAt ?? null,
    principalId: visitor.principalId,
    registrationId,
  }
}

/**
 * A provider's endpoint columns, so a refresh can find where to exchange a token.
 *
 * Measured on the live stand: the Cassandra provider row holds `discovery_url` ONLY - its `token_url`
 * and `issuer` are null. So the caller resolves the token endpoint from discovery, and this simply
 * reports what the row actually has rather than pretending a column is populated.
 */
export async function getProviderEndpoints(registrationId: string): Promise<{
  tokenUrl: string | null
  issuer: string | null
  discoveryUrl: string | null
  /**
   * The OIDC client id, which lives on this ROW rather than in the encrypted blob.
   *
   * This is the field whose absence broke token refresh: the blob at `auth_<registrationId>` holds only
   * `clientSecret` (measured: `keys -> ["clientSecret"]`), so a reader that expects the blob to supply
   * the client id finds nothing and gives up. The column is where it actually belongs.
   */
  clientId: string | null
} | null> {
  const { identityProvider } = await import('@/lib/server/db')
  const [row] = await db
    .select({
      tokenUrl: identityProvider.tokenUrl,
      issuer: identityProvider.issuer,
      discoveryUrl: identityProvider.discoveryUrl,
      clientId: identityProvider.clientId,
    })
    .from(identityProvider)
    .where(eq(identityProvider.registrationId, registrationId))
    .limit(1)
  return row ?? null
}

/**
 * Whether this conversation's person has a Cassandra sign-in with a stored token.
 *
 * The CHEAP, DECISIVE gate the turn runs first, before reading anything else. Most widget conversations
 * belong to someone with no Cassandra account - an anonymous portal visitor, or a trader who never
 * signed in through Cassandra - and this answers that question with one indexed join, so those turns
 * cost nothing beyond it. Deliberately does not decrypt or return the token: the caller only needs to
 * know whether to continue.
 */
export async function hasCassandraCredential(conversationId: ConversationId): Promise<boolean> {
  const visitor = await resolveVisitorUserId(conversationId)
  if (!visitor?.userId) return false
  const registrationId =
    (await findCassandraProviderRegistrationId()) ?? CASSANDRA_PROVIDER_REGISTRATION_ID
  const [row] = await db
    .select({ accessToken: account.accessToken })
    .from(account)
    .where(and(eq(account.userId, visitor.userId), eq(account.providerId, registrationId)))
    .orderBy(desc(account.createdAt))
    .limit(1)
  return Boolean(row?.accessToken)
}

/**
 * Persist a refreshed token for the person behind a credential.
 *
 * The credential carries the PRINCIPAL, while the token lives on the account row keyed by USER, so the
 * translation happens here - the one place that already knows both tables. Keeping it here also means
 * the turn logic never touches `db` directly, which is what lets the whole chain be tested with the
 * credentials module mocked.
 *
 * Only the two token columns and the expiry move, so the auth library's own bookkeeping is untouched.
 * The refresh token is written only when the provider ROTATED it: overwriting a good one with null
 * would break the next refresh.
 */
export async function persistRefreshedToken(input: {
  principalId: PrincipalId
  registrationId: string
  accessToken: string
  refreshToken?: string | null
  expiresAt?: Date | null
  execDb?: typeof db
}): Promise<void> {
  const exec = input.execDb ?? db
  const [owner] = await exec
    .select({ userId: principal.userId })
    .from(principal)
    .where(eq(principal.id, input.principalId))
    .limit(1)
  if (!owner?.userId) return

  try {
    await exec
      .update(account)
      .set({
        accessToken: input.accessToken,
        ...(input.refreshToken ? { refreshToken: input.refreshToken } : {}),
        // Only overwrite the expiry when the provider actually stated one. Writing null would erase a
        // known expiry, and an unknown expiry now counts as stale - so it would cause a needless refresh
        // on every turn rather than the intended one.
        ...(input.expiresAt ? { accessTokenExpiresAt: input.expiresAt } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(account.userId, owner.userId), eq(account.providerId, input.registrationId)))
  } catch (err) {
    // THE ERROR IS NOT RE-LOGGED WITH ITS MESSAGE. A drizzle driver error is thrown as
    // `DrizzleQueryError`, whose message embeds the statement AND ITS PARAMETERS - and one parameter
    // here is the fresh access token. The logger's redaction is key-based, so it cannot match a value
    // embedded in a message. Only the error's name is kept, which is enough to tell a connection fault
    // from a constraint violation without risking the secret.
    log.warn(
      {
        registrationId: input.registrationId,
        errorName: err instanceof Error ? err.name : 'unknown',
      },
      'storing the refreshed cassandra token failed'
    )
    return
  }

  // Deliberately no token material in the log line - only that the row was refreshed.
  log.info({ registrationId: input.registrationId }, 'cassandra access token refreshed')
}
