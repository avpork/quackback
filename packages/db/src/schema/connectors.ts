/**
 * Remote MCP connectors — the Agent Connectors catalog.
 *
 * One row per remote server: identity, auth, a cached tool catalog with
 * annotations, per-tool policies, and per-agent availability. Secret material
 * (bearer tokens / oauth tokens) is encrypted at rest (purpose
 * `connector-secrets`) and never round-trips to the client.
 */
import {
  pgTable,
  text,
  boolean,
  integer,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
  check,
  primaryKey,
} from 'drizzle-orm/pg-core'
import { relations, sql } from 'drizzle-orm'
import { typeIdWithDefault, typeIdColumn, typeIdColumnNullable } from '@quackback/ids/drizzle'
import { principal } from './auth'

export const CONNECTOR_AUTH_MODES = ['none', 'bearer', 'oauth'] as const
export type ConnectorAuthMode = (typeof CONNECTOR_AUTH_MODES)[number]

export const CONNECTOR_STATUSES = ['connected', 'error', 'disabled'] as const
export type ConnectorStatus = (typeof CONNECTOR_STATUSES)[number]

/**
 * Health of one PERSON's authorization for a connector. Deliberately narrower than
 * `CONNECTOR_STATUSES`: a person cannot "disable" the server, so `disabled` has no meaning here
 * and offering it would invite a state no code path can reach.
 */
export const CONNECTOR_USER_TOKEN_STATUSES = ['connected', 'error'] as const
export type ConnectorUserTokenStatus = (typeof CONNECTOR_USER_TOKEN_STATUSES)[number]

export const CONNECTOR_TOOL_POLICIES = ['always', 'approval', 'never'] as const
export type ConnectorToolPolicy = (typeof CONNECTOR_TOOL_POLICIES)[number]

export interface ConnectorToolAnnotations {
  readOnlyHint?: boolean
  destructiveHint?: boolean
}

export interface CachedConnectorTool {
  name: string
  title?: string
  description?: string
  annotations: ConnectorToolAnnotations
  /** JSON Schema for the tool's input, cached at discovery time. */
  inputSchema?: Record<string, unknown>
  inputSchemaHash?: string
  firstSeenAt: string
}

export interface ConnectorToolPolicies {
  groupDefaults: { read: ConnectorToolPolicy; write: ConnectorToolPolicy }
  tools: Record<string, ConnectorToolPolicy>
}

export interface ConnectorAssignments {
  agent: boolean
  copilot: boolean
  workspace?: boolean
}

// Key order is jsonb-canonical (length, then bytewise) so the serialized
// column default matches what postgres stores for the migration's default;
// the drift check compares the two strings byte for byte.
export const DEFAULT_CONNECTOR_TOOL_POLICIES: ConnectorToolPolicies = {
  tools: {},
  groupDefaults: { read: 'always', write: 'approval' },
}

export const DEFAULT_CONNECTOR_ASSIGNMENTS: ConnectorAssignments = {
  agent: false,
  copilot: false,
}

export const connectors = pgTable(
  'connectors',
  {
    id: typeIdWithDefault('connector')('id').primaryKey(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    url: text('url').notNull(),
    authMode: text('auth_mode', { enum: CONNECTOR_AUTH_MODES }).notNull(),
    /** Encrypted JSON. Never selected into a client DTO. */
    secrets: text('secrets'),
    status: text('status', { enum: CONNECTOR_STATUSES }).notNull().default('connected'),
    tools: jsonb('tools').$type<CachedConnectorTool[]>().notNull().default([]),
    toolPolicies: jsonb('tool_policies')
      .$type<ConnectorToolPolicies>()
      .notNull()
      .default(DEFAULT_CONNECTOR_TOOL_POLICIES),
    assignments: jsonb('assignments')
      .$type<ConnectorAssignments>()
      .notNull()
      .default(DEFAULT_CONNECTOR_ASSIGNMENTS),
    enabled: boolean('enabled').notNull().default(true),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    lastCallAt: timestamp('last_call_at', { withTimezone: true }),
    lastError: text('last_error'),
    lastErrorAt: timestamp('last_error_at', { withTimezone: true }),
    errorCount: integer('error_count').notNull().default(0),
    createdByPrincipalId: typeIdColumnNullable('principal')('created_by_principal_id').references(
      () => principal.id,
      { onDelete: 'set null' }
    ),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('connectors_slug_lower_unique').on(sql`lower(${table.slug})`),
    uniqueIndex('connectors_name_lower_unique').on(sql`lower(${table.name})`),
    index('connectors_enabled_idx').on(table.enabled),
    check('connectors_name_length_check', sql`char_length(${table.name}) BETWEEN 1 AND 80`),
    check('connectors_slug_length_check', sql`char_length(${table.slug}) BETWEEN 1 AND 20`),
    check('connectors_auth_mode_check', sql`${table.authMode} IN ('none', 'bearer', 'oauth')`),
    check('connectors_status_check', sql`${table.status} IN ('connected', 'error', 'disabled')`),
  ]
)

export const connectorsRelations = relations(connectors, ({ one }) => ({
  createdBy: one(principal, {
    fields: [connectors.createdByPrincipalId],
    references: [principal.id],
  }),
}))

/**
 * A person's own authorization for one connector.
 *
 * The remote server answers about the ASKING PERSON and reads whose account from the bearer
 * token, so a single connector-wide token can only ever describe one person. One row per
 * (connector, person) is what makes the answer personal.
 *
 * `secrets` stores ciphertext only, under purpose `connector-user-secrets` - a different purpose
 * from the connector's own, so the two kinds of secret do not share a derived key.
 *
 * Both foreign keys cascade: a token is a credential, not content. When the connector or the
 * person goes, the token must go with it rather than sit in the table as a live secret with no
 * owner.
 */
export const connectorUserTokens = pgTable(
  'connector_user_tokens',
  {
    connectorId: typeIdColumn('connector')('connector_id')
      .notNull()
      .references(() => connectors.id, { onDelete: 'cascade' }),
    principalId: typeIdColumn('principal')('principal_id')
      .notNull()
      .references(() => principal.id, { onDelete: 'cascade' }),
    /** Encrypted JSON. Never selected into a client DTO. */
    secrets: text('secrets').notNull(),
    status: text('status', { enum: CONNECTOR_USER_TOKEN_STATUSES }).notNull().default('connected'),
    lastError: text('last_error'),
    lastErrorAt: timestamp('last_error_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    connectedAt: timestamp('connected_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    // Named explicitly, as the other composite-key tables do (page_views, channel_identities,
    // slack_user_links): an unnamed key lets drizzle derive a name of its own, which then differs
    // from the migration's and shows up as schema drift.
    primaryKey({
      name: 'connector_user_tokens_pkey',
      columns: [table.connectorId, table.principalId],
    }),
    index('connector_user_tokens_principal_idx').on(table.principalId),
    check('connector_user_tokens_status_check', sql`${table.status} IN ('connected', 'error')`),
  ]
)

export const connectorUserTokensRelations = relations(connectorUserTokens, ({ one }) => ({
  connector: one(connectors, {
    fields: [connectorUserTokens.connectorId],
    references: [connectors.id],
  }),
  principal: one(principal, {
    fields: [connectorUserTokens.principalId],
    references: [principal.id],
  }),
}))
