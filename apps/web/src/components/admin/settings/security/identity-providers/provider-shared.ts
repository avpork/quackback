/**
 * Shared vocabulary for the identity-provider pages.
 *
 * The editor used to be one dialog that saved everything at once, so these
 * helpers could live inline. Split across two routed pages and five
 * independently-saving cards, they are the things every card has to agree on:
 * which query cache to invalidate, how a redirect URI is built, when a
 * connection test still vouches for the current config, and — most
 * importantly — how one card writes its own slice of the shared
 * `claim_mapping` column without erasing the slices it does not render.
 */
import { toast } from 'sonner'
import type { IntlShape } from 'react-intl'
import { oidcRedirectUri, type OidcRedirectStyle } from '@/lib/shared/oidc-redirect'
import {
  DEFAULT_IDENTITY_SOURCES,
  IDENTITY_SOURCES,
  OIDC_PROFILE_DEFAULTS,
  PROFILE_FIELDS,
  isProfileField,
  type IdentityProviderClaimMapping,
  type IdentitySource,
  type ProfileField,
} from '@/lib/shared/oidc-claim-mapping'
import type { IdentityProvider } from '@/lib/server/domains/settings/identity-providers.service'
import { MISSING_ROLE_NOTE, MISSING_ROLE_NOTE_ID } from './role-outcome'
import type { IdpKind } from '../idp-shortcuts'
import { sourcesAreDefault } from '@/lib/shared/sso-claim-mapping-edit'

/**
 * Everything the editor says about one profile field: its row label, the
 * muted line under it saying what the field expects, the dialog description
 * where the claim is chosen, and what the test sign-in column shows when the
 * field gets nothing from the test.
 *
 * Every phrase carries its catalog key beside the English, because this module
 * has no hooks: a surface that holds intl formats `*Id` with
 * `defaultMessage: <english>` (see `claim-row-dialog.tsx`). The consumers of
 * `hintId`, `emptyTestTextId` and the unsupported-row `detailId` live in
 * `claims-table.tsx` and `outcome-preview-rail.tsx`, which are another group's
 * files and still print the plain English.
 */
export const PROFILE_FIELD_SPECS: Record<
  ProfileField,
  {
    label: string
    labelId: string
    hint: string
    hintId: string
    helper: string
    helperId: string
    emptyTestText: string
    emptyTestTextId: string
  }
> = {
  id: {
    label: 'Account ID',
    labelId: 'admin.settings.security.identityProviders.profileField.id',
    hint: 'Unique, never changes',
    hintId: 'admin.settings.security.identityProviders.profileField.id.hint',
    helper:
      'Matches accounts on every sign-in. Choose a stable, unique value. Leave blank for the standard behaviour: sub, then a userinfo id fallback for older providers. Setting sub explicitly turns that fallback off.',
    helperId: 'admin.settings.security.identityProviders.profileField.id.helper',
    emptyTestText: 'Not sent',
    emptyTestTextId: 'admin.settings.security.identityProviders.emptyTest.notSent',
  },
  email: {
    label: 'Email',
    labelId: 'admin.settings.security.identityProviders.profileField.email',
    hint: 'Email address',
    hintId: 'admin.settings.security.identityProviders.profileField.email.hint',
    helper: 'Set when the account is created.',
    helperId: 'admin.settings.security.identityProviders.profileField.email.helper',
    emptyTestText: 'Not sent',
    emptyTestTextId: 'admin.settings.security.identityProviders.emptyTest.notSent',
  },
  name: {
    label: 'Name',
    labelId: 'admin.settings.security.identityProviders.profileField.name',
    hint: 'Display name',
    hintId: 'admin.settings.security.identityProviders.profileField.name.hint',
    helper:
      'Set when the account is created. If missing, a name is generated from a username or the account ID.',
    helperId: 'admin.settings.security.identityProviders.profileField.name.helper',
    emptyTestText: 'Not sent',
    emptyTestTextId: 'admin.settings.security.identityProviders.emptyTest.notSent',
  },
  username: {
    label: 'Username',
    labelId: 'admin.settings.security.identityProviders.profileField.username',
    hint: 'Used when no name is sent',
    hintId: 'admin.settings.security.identityProviders.profileField.username.hint',
    helper:
      'Names the account when the provider sends no name. Unmapped, it uses preferred_username, then nickname.',
    helperId: 'admin.settings.security.identityProviders.profileField.username.helper',
    emptyTestText: 'Name is used',
    emptyTestTextId: 'admin.settings.security.identityProviders.emptyTest.nameUsed',
  },
  image: {
    label: 'Avatar',
    labelId: 'admin.settings.security.identityProviders.profileField.avatar',
    hint: 'Image URL',
    hintId: 'admin.settings.security.identityProviders.profileField.avatar.hint',
    helper: "Choose the claim that holds a link to the person's picture.",
    helperId: 'admin.settings.security.identityProviders.profileField.avatar.helper',
    emptyTestText: 'Not sent, initials are shown',
    emptyTestTextId: 'admin.settings.security.identityProviders.emptyTest.notSentInitials',
  },
}

export const PEOPLE_TYPE_LABEL: Record<string, string> = {
  string: 'Text',
  number: 'Number',
  boolean: 'Boolean',
  date: 'Date',
  currency: 'Currency',
}

/** The catalog key for each `PEOPLE_TYPE_LABEL` value, for surfaces with intl. */
export const PEOPLE_TYPE_LABEL_IDS: Record<string, string> = {
  string: 'admin.settings.security.identityProviders.peopleType.string',
  number: 'admin.settings.security.identityProviders.peopleType.number',
  boolean: 'admin.settings.security.identityProviders.peopleType.boolean',
  date: 'admin.settings.security.identityProviders.peopleType.date',
  currency: 'admin.settings.security.identityProviders.peopleType.currency',
}

export const SOURCE_LABELS: Record<IdentitySource, string> = {
  idToken: 'ID token',
  userinfo: 'Userinfo',
  accessTokenJwt: 'Access-token JWT',
}

/** The catalog key for each `SOURCE_LABELS` value, for the surfaces that can
 *  format one (this module has no hooks). */
export const SOURCE_LABEL_IDS: Record<IdentitySource, string> = {
  idToken: 'admin.settings.security.identityProviders.source.idToken',
  userinfo: 'admin.settings.security.identityProviders.source.userinfo',
  accessTokenJwt: 'admin.settings.security.identityProviders.source.accessTokenJwt',
}

export const IDENTITY_PROVIDERS_KEY = ['settings', 'identityProviders'] as const

/** Where both provider pages go "back" to: the Sign-in tab that lists them. */
export const SIGN_IN_TAB = {
  to: '/admin/settings/security/authentication',
  search: { tab: 'sign-in' as const },
} as const

/** The parent of both provider pages in the breadcrumb row. The `labelId`
 *  beside the English is formatted by the pages (see `provider-create-page`),
 *  because this module cannot call a hook. */
export const SSO_CRUMBS = [
  {
    label: 'Access & Security',
    labelId: 'admin.settings.security.identityProviders.crumbs.accessAndSecurity',
    ...SIGN_IN_TAB,
  },
] as const

/** The breadcrumb rows worded for the viewer. A page calls this with the
 *  optional intl it already holds, so the English above is only the default. */
export function crumbsFor(
  intl: Pick<IntlShape, 'formatMessage'>,
  crumbs: readonly {
    label: string
    labelId: string
    to: string
    search: Record<string, unknown>
  }[]
): { label: string; to: string; search: Record<string, unknown> }[] {
  return crumbs.map((crumb) => ({
    ...crumb,
    label: intl.formatMessage({ id: crumb.labelId, defaultMessage: crumb.label }),
  }))
}

export const IDP_KIND_OPTIONS: IdpKind[] = ['okta', 'auth0', 'entra', 'keycloak', 'google', 'other']

/** The role section of `claim_mapping` — the claim→role rules. */
export type RoleMapping = NonNullable<IdentityProviderClaimMapping['role']>

/** Redirect URI the admin copies into the IdP: the one sign-in sends for a
 *  provider with this redirect style (see `oidc-redirect.ts`). */
export function redirectUriFor(
  baseUrl: string | undefined,
  registrationId: string,
  style: OidcRedirectStyle
): string {
  // Build from the SERVER's configured base URL (what Better-Auth actually uses
  // for the OAuth redirect_uri), not window.location.origin — those diverge
  // behind a proxy/tunnel (e.g. ngrok) and a mismatch breaks the OAuth flow.
  const origin = baseUrl || (typeof window !== 'undefined' ? window.location.origin : '')
  return oidcRedirectUri(origin, registrationId, style)
}

/** New providers get an `oidc_<id>` registrationId (stable across the
 *  migration; drives the redirect URI + `account.provider_id`). */
export function newRegistrationId(): string {
  return `oidc_${Math.random().toString(36).slice(2, 10)}`
}

/** Connection-test freshness from the provider's last successful test vs. its
 *  last redirect-affecting change. Drives the connection status line, the
 *  header pill, and the enforcement-unlock gate — only `verified` may turn
 *  enforcement on. Mirrors the server-side
 *  `isSsoEnforcementUnlocked(provider, null)` predicate. */
export type ConnectionTestState =
  { kind: 'unsaved' | 'untested' | 'stale' } | { kind: 'verified'; testedAt: string }

export function getConnectionTestState(provider: IdentityProvider | null): ConnectionTestState {
  if (!provider) return { kind: 'unsaved' }
  const testedMs = provider.lastSuccessfulTestAt
    ? new Date(provider.lastSuccessfulTestAt).getTime()
    : null
  if (testedMs === null || Number.isNaN(testedMs)) return { kind: 'untested' }
  const changedMs = provider.detailsChangedAt ? new Date(provider.detailsChangedAt).getTime() : null
  if (changedMs !== null && !Number.isNaN(changedMs) && testedMs <= changedMs) {
    return { kind: 'stale' }
  }
  return { kind: 'verified', testedAt: provider.lastSuccessfulTestAt! }
}

/**
 * Merge one section into a provider's stored `claim_mapping`, leaving every
 * other section exactly as it was found.
 *
 * `claim_mapping` is a single jsonb column with named sections (`profile`,
 * `role`, `attributes`). The mapping card now edits all three, but persist is
 * ops-based so unknown siblings survive. A card that rebuilt the whole object
 * would still drop whatever it does not render, so sections are patched, never
 * rebuilt.
 *
 * An empty section is dropped and an empty object becomes `null`, so a
 * provider with nothing configured persists as `null` rather than `{}` — the
 * canonical "not configured" state everywhere else in this column.
 */
export function mergeClaimMapping(
  current: IdentityProviderClaimMapping | null | undefined,
  patch: Partial<IdentityProviderClaimMapping>
): IdentityProviderClaimMapping | null {
  const next: IdentityProviderClaimMapping = { ...(current ?? {}), ...patch }
  if (!next.role) delete next.role
  if (!next.profile || Object.keys(next.profile).length === 0) delete next.profile
  if (!next.attributes || Object.keys(next.attributes).length === 0) delete next.attributes
  return Object.keys(next).length > 0 ? next : null
}

/**
 * Patch just `profile.allowMissingEmail`, keeping the rest of the profile
 * section (`sources`, `claims`) verbatim. Off writes no key at all: absent
 * means "not configured" everywhere else in this column, and an explicit
 * `false` would make an untouched provider look deliberately configured.
 */
export function withAllowMissingEmail(
  profile: IdentityProviderClaimMapping['profile'],
  allow: boolean
): IdentityProviderClaimMapping['profile'] {
  const rest = { ...(profile ?? {}) }
  delete rest.allowMissingEmail
  if (allow) return { ...rest, allowMissingEmail: true }
  return Object.keys(rest).length > 0 ? rest : undefined
}

/**
 * A role mapping with no rules and no sign-in sync does nothing, so it is
 * persisted as absent (the canonical "no mapping" state). A custom claim path
 * on its own is inert.
 */
/** The attributes section of `claim_mapping` — claim → person-attribute rows. */
export type AttributeMapping = NonNullable<IdentityProviderClaimMapping['attributes']>

/**
 * Drop rows with an empty path or key. Persist `undefined` when nothing
 * remains so `mergeClaimMapping` deletes the section. Flags are kept only
 * when at least one row survives.
 */
export function normalizeAttributeMapping(
  mapping: AttributeMapping | null | undefined
): AttributeMapping | undefined {
  if (!mapping) return undefined
  const map = (mapping.map ?? []).filter(
    (row) => row.claimPath.trim() !== '' && row.attributeKey.trim() !== ''
  )
  if (map.length === 0) return undefined
  const next: AttributeMapping = { map }
  if (mapping.overrideExisting === true) next.overrideExisting = true
  if (mapping.syncOnSignIn === true) next.syncOnSignIn = true
  return next
}

export function normalizeRoleMapping(mapping: RoleMapping | null): RoleMapping | undefined {
  if (!mapping) return undefined
  if (mapping.rules.length === 0 && mapping.syncOnEverySignIn !== true) return undefined
  return mapping
}

/**
 * A short reason the claim mapping will not do what it looks like it does, or
 * null when it is fine. Surfaced as a header pill because identity resolution
 * runs on every sign-in: a rule that can never match is indistinguishable from
 * a working one until someone cannot get the role they were promised.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function blankSupportedPath(value: unknown): boolean {
  return typeof value === 'string' && value.length > 0 && value.trim() === ''
}

export function identityMappingIssue(
  claimMapping: IdentityProviderClaimMapping | null | undefined
): string | null {
  if (!claimMapping) return null
  const profile = claimMapping.profile
  if (profile && isRecord(profile)) {
    const claims = isRecord(profile.claims) ? profile.claims : null
    if (claims) {
      const blank = PROFILE_FIELDS.find((field) => blankSupportedPath(claims[field]))
      if (blank) return `${PROFILE_FIELD_SPECS[blank].label} mapping has no claim path`
    }
    if (Array.isArray(profile.sources)) {
      const kept = profile.sources.filter((s) =>
        (IDENTITY_SOURCES as readonly string[]).includes(s as string)
      )
      if (profile.sources.length > 0 && kept.length === 0) {
        return 'Identity sources are not valid'
      }
    }
  }
  const role = claimMapping.role
  if (!role) return null
  if (role.rules.some((r) => r.whenContains.trim() === '')) return 'A role rule has no value'
  if (role.claimPath.trim() === '') return 'Role mapping has no claim path'
  if (role.rules.length === 0 && role.syncOnEverySignIn === true) {
    return 'Role sync is on with no rules'
  }
  return null
}

/**
 * The catalog entry for an `identityMappingIssue` sentence. That helper stays
 * plain English (it is asserted verbatim in tests), so a surface that holds
 * intl words the sentence through this instead of printing the raw string.
 */
export function identityMappingIssueMessage(
  issue: string,
  intl: Pick<IntlShape, 'formatMessage'>
): {
  id: string
  defaultMessage: string
  values?: Record<string, string>
} {
  const blank = PROFILE_FIELDS.find((field) =>
    issue.startsWith(`${PROFILE_FIELD_SPECS[field].label} mapping has no claim path`)
  )
  if (blank) {
    const field = intl.formatMessage({
      id: PROFILE_FIELD_SPECS[blank].labelId,
      defaultMessage: PROFILE_FIELD_SPECS[blank].label,
    })
    return {
      id: 'admin.settings.security.identityProviders.issue.blankProfilePath',
      defaultMessage: '{field} mapping has no claim path',
      values: { field },
    }
  }
  if (issue === MISSING_ROLE_NOTE) {
    return {
      // The message's own key, taken from the module that owns the English. The
      // literal below was a duplicate of it and could drift.
      id: MISSING_ROLE_NOTE_ID,
      defaultMessage: issue,
    }
  }
  if (issue === 'Identity sources are not valid') {
    return {
      id: 'admin.settings.security.identityProviders.issue.invalidSources',
      defaultMessage: issue,
    }
  }
  if (issue === 'A role rule has no value') {
    return {
      id: 'admin.settings.security.identityProviders.issue.ruleNoValue',
      defaultMessage: issue,
    }
  }
  if (issue === 'Role mapping has no claim path') {
    return {
      id: 'admin.settings.security.identityProviders.issue.roleNoClaimPath',
      defaultMessage: issue,
    }
  }
  return {
    id: 'admin.settings.security.identityProviders.issue.roleSyncNoRules',
    defaultMessage: issue,
  }
}

/**
 * Whether a stored claim path changes what sign-in reads for a field. Any
 * stored Account ID does, even `sub`, because an explicit path turns off the
 * userinfo `id` fallback. Any stored username does, even `preferred_username`,
 * because a mapped username claim is read alone, without `nickname`. Every
 * other field is custom only off its standard claim.
 */
export function isCustomProfilePath(field: ProfileField, path: unknown): boolean {
  if (typeof path !== 'string' || path.trim() === '') return false
  if (field === 'id' || field === 'username') return true
  return path.trim() !== OIDC_PROFILE_DEFAULTS[field]
}

/**
 * Drop display-only OIDC defaults so an untouched table Save does not persist
 * `profile`. Profile sync is kept only when on.
 */
export function normalizeProfileClaims(
  profile: IdentityProviderClaimMapping['profile'] | undefined
): IdentityProviderClaimMapping['profile'] | undefined {
  if (!profile) return undefined
  const next: NonNullable<IdentityProviderClaimMapping['profile']> = {}
  if (profile.allowMissingEmail === true) next.allowMissingEmail = true
  if (profile.syncOnSignIn === true) next.syncOnSignIn = true
  if (profile.sources && !sourcesAreDefault(profile.sources)) {
    const sources = profile.sources.filter((s) =>
      (IDENTITY_SOURCES as readonly string[]).includes(s)
    )
    if (sources.length > 0) next.sources = sources
  }
  const claims: NonNullable<NonNullable<IdentityProviderClaimMapping['profile']>['claims']> = {}
  const rawClaims = profile.claims ?? {}
  for (const field of PROFILE_FIELDS) {
    const path = rawClaims[field]
    if (typeof path === 'string' && isCustomProfilePath(field, path)) claims[field] = path.trim()
  }
  if (Object.keys(claims).length > 0) next.claims = claims
  return Object.keys(next).length > 0 ? next : undefined
}

export function hasCustomProfileClaims(
  mapping: IdentityProviderClaimMapping | null | undefined
): boolean {
  return buildProfileRows(mapping).some((row) => !row.isDefault)
}

/** Profile claim keys beyond the five profile fields: legacy or
 *  forward-compatible entries this UI cannot edit but must keep showing so
 *  they are not mistaken for a standard mapping. */
export function extraProfileClaimKeys(
  mapping: IdentityProviderClaimMapping | null | undefined
): string[] {
  const claims = mapping?.profile?.claims
  if (!claims) return []
  return Object.keys(claims).filter((key) => !isProfileField(key))
}

export type PeopleDefinition = { key: string; label: string; type: string }

export type ClaimsProfileRow = {
  kind: 'profile'
  field: ProfileField
  label: string
  /** The catalog key for `label`; the table words the row through it. */
  labelId: string
  /** What the field expects, shown under the label in the editor. */
  hint: string
  hintId: string
  path: string
  isDefault: boolean
}

export type ClaimsPeopleRow = {
  kind: 'people'
  baselineIndex: number
  claimPath: string
  attributeKey: string
  label: string
  typeLabel: string | null
  /** The catalog key for `typeLabel`, for a surface that holds intl. */
  typeLabelId: string | null
  orphaned: boolean
  duplicate: boolean
}

export type ClaimsUnsupportedRow = {
  kind: 'unsupported'
  id: string
  label: string
  detail: string
  /** The catalog key for `detail`, for a surface that holds intl. */
  detailId: string
}

export type ClaimsTableRow = ClaimsProfileRow | ClaimsPeopleRow | ClaimsUnsupportedRow

export type AddClaimTarget = { kind: 'people'; key: string; label: string; attrType: string }

/**
 * The five profile fields, always present, in table order, each showing its
 * stored claim or the standard one. Custom per `isCustomProfilePath`.
 */
export function buildProfileRows(
  mapping: IdentityProviderClaimMapping | null | undefined
): ClaimsProfileRow[] {
  return PROFILE_FIELDS.map((field) => {
    const stored = mapping?.profile?.claims?.[field]
    const path = typeof stored === 'string' ? stored.trim() : ''
    return {
      kind: 'profile',
      field,
      label: PROFILE_FIELD_SPECS[field].label,
      labelId: PROFILE_FIELD_SPECS[field].labelId,
      hint: PROFILE_FIELD_SPECS[field].hint,
      hintId: PROFILE_FIELD_SPECS[field].hintId,
      path: path || OIDC_PROFILE_DEFAULTS[field],
      isDefault: !isCustomProfilePath(field, path),
    }
  })
}

export function buildClaimsTableModel({
  mapping,
  definitions,
}: {
  mapping: IdentityProviderClaimMapping | null | undefined
  definitions: PeopleDefinition[]
}): { profile: ClaimsProfileRow[]; additional: ClaimsTableRow[] } {
  const profile = buildProfileRows(mapping)
  // Role rules are the Roles card's; this table lists what is read about a person.
  const additional: ClaimsTableRow[] = []
  const defByKey = new Map(definitions.map((d) => [d.key, d]))
  const map = mapping?.attributes?.map ?? []
  const keyCounts = new Map<string, number>()
  for (const row of map) {
    if (row.attributeKey)
      keyCounts.set(row.attributeKey, (keyCounts.get(row.attributeKey) ?? 0) + 1)
  }
  map.forEach((row, baselineIndex) => {
    const def = defByKey.get(row.attributeKey)
    additional.push({
      kind: 'people',
      baselineIndex,
      claimPath: row.claimPath,
      attributeKey: row.attributeKey,
      label: def?.label ?? row.attributeKey,
      typeLabel: def ? (PEOPLE_TYPE_LABEL[def.type] ?? def.type) : null,
      typeLabelId: def && PEOPLE_TYPE_LABEL_IDS[def.type] ? PEOPLE_TYPE_LABEL_IDS[def.type] : null,
      orphaned: Boolean(row.attributeKey) && !def,
      duplicate: Boolean(row.attributeKey) && (keyCounts.get(row.attributeKey) ?? 0) > 1,
    })
  })
  for (const key of extraProfileClaimKeys(mapping)) {
    additional.push({
      kind: 'unsupported',
      id: `profile.claims.${key}`,
      label: key,
      detail: 'Stored on this provider and not editable here. Saving other rows keeps it.',
      detailId: 'admin.settings.security.identityProviders.unsupportedRow.detail',
    })
  }
  return { profile, additional }
}

/**
 * Whether the provider reads identity from a non-standard source list. Shown
 * as a compatibility exception on the Profile card.
 */
export function hasCustomSources(
  mapping: IdentityProviderClaimMapping | null | undefined
): boolean {
  return !sourcesAreDefault(mapping?.profile?.sources)
}

export function availableAddTargets({
  mapping,
  definitions,
}: {
  mapping: IdentityProviderClaimMapping | null | undefined
  definitions: PeopleDefinition[]
}): AddClaimTarget[] {
  const targets: AddClaimTarget[] = []
  const used = new Set(
    (mapping?.attributes?.map ?? []).map((row) => row.attributeKey).filter(Boolean)
  )
  for (const def of definitions) {
    if (used.has(def.key)) continue
    targets.push({ kind: 'people', key: def.key, label: def.label, attrType: def.type })
  }
  return targets
}

export function draftSources(
  mapping: IdentityProviderClaimMapping | null | undefined
): IdentitySource[] {
  const sources = mapping?.profile?.sources
  if (sources && sources.length > 0) return sources
  return [...DEFAULT_IDENTITY_SOURCES]
}

/**
 * Guard the fields a provider cannot be saved without. The create page checks
 * both; on the detail page the connection form owns the client ID and the
 * sign-in appearance form owns the display name, so each passes only what it
 * renders.
 *
 * Returns true when the caller should stop. The offending input is scrolled
 * to and focused because the forms are long enough for the field to be
 * off-screen when the toast fires.
 */
export function reportMissingIdpFields(
  fields: { label?: string; clientId?: string },
  intl?: Pick<IntlShape, 'formatMessage'>
): boolean {
  const missing =
    fields.clientId !== undefined && !fields.clientId.trim()
      ? 'idp-client-id'
      : fields.label !== undefined && !fields.label.trim()
        ? 'idp-label'
        : null
  if (!missing) return false
  const message =
    missing === 'idp-label'
      ? {
          id: 'admin.settings.security.identityProviders.validation.displayNameRequired',
          defaultMessage: 'Display name is required.',
        }
      : {
          id: 'admin.settings.security.identityProviders.validation.clientIdRequired',
          defaultMessage: 'Client ID is required.',
        }
  toast.error(intl ? intl.formatMessage(message) : message.defaultMessage)
  const field = document.getElementById(missing)
  field?.scrollIntoView({ block: 'center' })
  field?.focus()
  return true
}
