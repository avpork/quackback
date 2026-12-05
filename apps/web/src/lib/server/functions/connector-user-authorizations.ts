/**
 * Server functions for ONE PERSON's authorization of an MCP connector.
 *
 * These are what the Support surface calls: a person connects their own account to the workspace's
 * connector, sees whether it is still good, and can disconnect it. The admin's connector settings
 * stay where they are - this is not a second connector, it is one person's grant on the existing
 * one.
 *
 * DELIBERATELY NOT GATED ON A TEAM PERMISSION. The whole point is that a portal user - who holds
 * no team authority at all and cannot even create an API key - can authorize themselves. Gating
 * this on `SETTINGS_MANAGE` would make the feature unreachable by exactly the people it is for.
 * What protects it instead: the caller can only ever act on THEIR OWN principal, which comes from
 * the session and never from the request body.
 */
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { requireAuth } from '@/lib/server/functions/auth-helpers'
import { PERMISSIONS } from '@/lib/shared/permissions'
import {
  getConnector,
  listConnectors,
} from '@/lib/server/domains/assistant/connectors/connectors.service'
import {
  countUserTokens,
  getUserTokenRow,
} from '@/lib/server/domains/assistant/connectors/connector-user-tokens.service'
import {
  disconnectConnectorUser,
  startConnectorUserOAuth,
} from '@/lib/server/domains/assistant/connectors/connector-user-tokens.oauth'
import type { ConnectorId } from '@quackback/ids'

/**
 * The connectors a person could authorize, with their own status.
 *
 * Only OAuth connectors can be authorized per person: a `bearer` connector carries one manual
 * token that belongs to the workspace, and `none` needs no credentials at all. Listing them
 * would offer a control that cannot work.
 */
export const listMyConnectorAuthorizationsFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    const auth = await requireAuth()
    const rows = await listConnectors()
    const mine = await Promise.all(
      rows
        .filter((row) => row.authMode === 'oauth' && row.enabled && row.status !== 'disabled')
        .map(async (row) => {
          const token = await getUserTokenRow(row.id, auth.principal.id)
          return {
            id: row.id,
            name: row.name,
            status: token?.status ?? ('unconnected' as const),
            lastError: token?.lastError ?? null,
            connectedAt: token?.connectedAt ?? null,
          }
        })
    )
    return { connectors: mine }
  }
)

/** Begin this person's authorization; returns the URL the browser should open. */
export const startMyConnectorAuthorizationFn = createServerFn({ method: 'POST' })
  .validator(z.object({ connectorId: z.string().min(1) }))
  .handler(async ({ data, request }) => {
    const auth = await requireAuth()
    const row = await getConnector(data.connectorId as ConnectorId)
    if (!row || !row.enabled || row.status === 'disabled') {
      return { authorizationUrl: null as string | null, error: 'connector_unavailable' as const }
    }
    const { authorizationUrl } = await startConnectorUserOAuth(row.id, auth.principal.id, request)
    return { authorizationUrl, error: null }
  })

/** Forget this person's authorization. The connector keeps working for everyone else. */
export const disconnectMyConnectorFn = createServerFn({ method: 'POST' })
  .validator(z.object({ connectorId: z.string().min(1) }))
  .handler(async ({ data }) => {
    const auth = await requireAuth()
    const row = await getConnector(data.connectorId as ConnectorId)
    if (!row) return { ok: false as const }
    await disconnectConnectorUser(row.id, auth.principal.id)
    return { ok: true as const }
  })

/**
 * How many people have authorized a connector, for the admin's own screen.
 *
 * A COUNT, never a name list: an administrator may need to know whether personalization is in
 * use, and does not thereby need to learn which trader connected when.
 */
export const countConnectorUserTokensFn = createServerFn({ method: 'GET' })
  .validator(z.object({ connectorId: z.string().min(1) }))
  .handler(async ({ data }) => {
    await requireAuth({ permission: PERMISSIONS.SETTINGS_MANAGE })
    const row = await getConnector(data.connectorId as ConnectorId)
    if (!row) return { count: 0 }
    return { count: await countUserTokens(row.id) }
  })
