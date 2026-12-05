/**
 * A person's own authorization for one MCP connector.
 *
 * WHY THIS EXISTS. The remote MCP server answers about the ASKING PERSON: its `get_balance`
 * takes no arguments and reads whose account to describe from the bearer token. The connector's
 * own `secrets` column holds ONE token, so with it every trader would be shown the balance of
 * whoever connected the server - wrong for them and a disclosure of someone else's money.
 * Personalising the answer requires one token PER (connector, person).
 *
 * WHAT THIS MODULE DOES NOT DO. It never decides whether a caller may use a connector; that is
 * the existing assignment and policy machinery. It answers exactly one question - "which token
 * should this turn use?" - and it prefers the asking person's own token, falling back to the
 * connector's workspace token only when the server is not a per-person one.
 *
 * SECRETS. Ciphertext only, under `connector-user-secrets`: a DISTINCT HKDF purpose from the
 * connector's own, so one derived key never opens the other's rows. Nothing here returns a
 * token to a client.
 */
import { and, eq } from 'drizzle-orm'
import { db as defaultDb, connectorUserTokens } from '@/lib/server/db'
import type { Executor } from '@/lib/server/domains/principals/principal.factory'
import type { ConnectorId, PrincipalId } from '@quackback/ids'
import { encrypt, decrypt } from '@/lib/server/encryption'
import { logger } from '@/lib/server/logger'
import type { ConnectorOAuthSecrets } from './oauth-provider'

const log = logger.child({ component: 'assistant-connectors-user-tokens' })

/** A separate purpose from the connector's own, so the two secrets do not share a derived key. */
export const CONNECTOR_USER_SECRETS_PURPOSE = 'connector-user-secrets'

/** The encrypted payload for one person's authorization. */
export interface ConnectorUserSecrets {
  accessToken?: string
  refreshToken?: string
  expiresAt?: string
  clientId?: string
  clientSecret?: string
  tokenEndpoint?: string
  codeVerifier?: string
}

export type ConnectorUserTokenRow = typeof connectorUserTokens.$inferSelect

export function encryptUserSecrets(secrets: ConnectorUserSecrets): string {
  return encrypt(JSON.stringify(secrets), CONNECTOR_USER_SECRETS_PURPOSE)
}

export function decryptUserSecrets(ciphertext: string | null): ConnectorUserSecrets {
  if (!ciphertext) return {}
  try {
    return JSON.parse(decrypt(ciphertext, CONNECTOR_USER_SECRETS_PURPOSE)) as ConnectorUserSecrets
  } catch (err) {
    log.error({ err }, 'connector user secrets decryption failed')
    return {}
  }
}

export async function getUserTokenRow(
  connectorId: ConnectorId,
  principalId: PrincipalId,
  execDb: Executor = defaultDb
): Promise<ConnectorUserTokenRow | null> {
  const [row] = await execDb
    .select()
    .from(connectorUserTokens)
    .where(
      and(
        eq(connectorUserTokens.connectorId, connectorId),
        eq(connectorUserTokens.principalId, principalId)
      )
    )
    .limit(1)
  return row ?? null
}

/**
 * Store (or replace) one person's authorization.
 *
 * Upsert rather than insert: reconnecting overwrites the previous token, and the composite key is
 * exactly what makes "the same person, the same connector" a single row.
 */
export async function saveUserToken(
  connectorId: ConnectorId,
  principalId: PrincipalId,
  secrets: ConnectorUserSecrets,
  execDb: Executor = defaultDb
): Promise<ConnectorUserTokenRow> {
  const ciphertext = encryptUserSecrets(secrets)
  const [row] = await execDb
    .insert(connectorUserTokens)
    .values({
      connectorId,
      principalId,
      secrets: ciphertext,
      status: 'connected',
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [connectorUserTokens.connectorId, connectorUserTokens.principalId],
      set: {
        secrets: ciphertext,
        status: 'connected',
        lastError: null,
        lastErrorAt: null,
        updatedAt: new Date(),
      },
    })
    .returning()
  return row!
}

export async function deleteUserToken(
  connectorId: ConnectorId,
  principalId: PrincipalId,
  execDb: Executor = defaultDb
): Promise<void> {
  await execDb
    .delete(connectorUserTokens)
    .where(
      and(
        eq(connectorUserTokens.connectorId, connectorId),
        eq(connectorUserTokens.principalId, principalId)
      )
    )
}

export async function markUserTokenError(
  connectorId: ConnectorId,
  principalId: PrincipalId,
  message: string,
  execDb: Executor = defaultDb
): Promise<void> {
  await execDb
    .update(connectorUserTokens)
    .set({ status: 'error', lastError: message, lastErrorAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(connectorUserTokens.connectorId, connectorId),
        eq(connectorUserTokens.principalId, principalId)
      )
    )
}

export async function touchUserToken(
  connectorId: ConnectorId,
  principalId: PrincipalId,
  execDb: Executor = defaultDb
): Promise<void> {
  await execDb
    .update(connectorUserTokens)
    .set({ lastUsedAt: new Date(), status: 'connected', lastError: null, updatedAt: new Date() })
    .where(
      and(
        eq(connectorUserTokens.connectorId, connectorId),
        eq(connectorUserTokens.principalId, principalId)
      )
    )
}

/** How many people have authorized this connector - a count for the admin screen, never a name list leak. */
export async function countUserTokens(
  connectorId: ConnectorId,
  execDb: Executor = defaultDb
): Promise<number> {
  const rows = await execDb
    .select({ principalId: connectorUserTokens.principalId })
    .from(connectorUserTokens)
    .where(eq(connectorUserTokens.connectorId, connectorId))
  return rows.length
}

/** Re-exported so callers do not need the OAuth module just to name the payload type. */
export type { ConnectorOAuthSecrets }
