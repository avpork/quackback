/**
 * How sign-in picks a role, in the order it really runs: role rules first
 * (first match wins, regardless of email domain), then the provider's default
 * role for an email at one of its verified domains, then nothing (the person
 * stays a portal user). The Roles card, the preview rail and the lockout
 * guard all read the same answer from here.
 */
import type { ClaimRoleRule } from '@/lib/shared/oidc-claim-mapping'
import type { IntlShape } from 'react-intl'
import { SYSTEM_ROLES } from '@/lib/shared/permissions'
import type { Role } from '@/lib/shared/roles'
import { DEFAULT_PROVISION_ROLE } from '@/lib/shared/sso-mapping-preview'

/** One rule as the editor holds it. A custom role rides the member tier and
 *  names its role by id. */
export type RoleRuleDraft = ClaimRoleRule

/** Which role a preset names, in English. A surface that holds intl formats
 *  `ROLE_PRESET_LABEL_IDS[role]` with `defaultMessage: ROLE_PRESET_LABELS[role]`;
 *  the pure helpers below have no hooks and read the English directly. */
export const ROLE_PRESET_LABELS: Record<Role, string> = {
  admin: 'Admin',
  member: 'Member',
  user: 'Portal user',
}

/** The catalog key for each `ROLE_PRESET_LABELS` value. */
export const ROLE_PRESET_LABEL_IDS: Record<Role, string> = {
  admin: 'admin.settings.security.identityProviders.rolesCard.preset.admin',
  member: 'admin.settings.security.identityProviders.rolesCard.preset.member',
  user: 'admin.settings.security.identityProviders.rolesCard.portalUser',
}

/** The catalog key for `MISSING_ROLE_NOTE`. */
export const MISSING_ROLE_NOTE_ID =
  'admin.settings.security.identityProviders.rolesCard.missingRoleNote'

/** The default role sign-in applies: the saved one, else `DEFAULT_PROVISION_ROLE`. */
export function effectiveDefaultRole(autoProvisionRole: Role | null | undefined): Role {
  return autoProvisionRole ?? DEFAULT_PROVISION_ROLE
}

export function verifiedDomainNames(
  domains: ReadonlyArray<{ name: string; verifiedAt: string | null }>
): string[] {
  return domains.filter((d) => d.verifiedAt).map((d) => d.name)
}

function canonicalDomain(value: string): string {
  return value.trim().toLowerCase().replace(/\.$/, '')
}

export function isEmailAtDomains(
  email: string | null | undefined,
  domains: readonly string[]
): boolean {
  if (!email) return false
  const at = email.lastIndexOf('@')
  if (at < 0) return false
  const domain = canonicalDomain(email.slice(at + 1))
  return domains.some((d) => canonicalDomain(d) === domain)
}

/** What a rule naming a deleted role (or the Owner preset) does: nothing. */
export const MISSING_ROLE_NOTE =
  'Role no longer exists. This rule changes nothing until you pick another role.'

/**
 * The sentences `describeSignInRole` builds, each with its catalog key. The
 * caller passes an `intl` (matching the pattern the rest of this feature uses
 * for pure helpers) and gets the same English when there is no provider.
 */
const ROLE_OUTCOME_TEXTS = {
  unsaved: {
    id: 'admin.settings.security.identityProviders.rolesCard.outcome.unsaved',
    defaultMessage: 'unsaved',
  },
  ruleMissing: {
    id: 'admin.settings.security.identityProviders.rolesCard.outcome.ruleMissing',
    defaultMessage: 'rule {number} names a role that no longer exists',
  },
  noChange: {
    id: 'admin.settings.security.identityProviders.rolesCard.outcome.noChange',
    defaultMessage: 'No change',
  },
  customRole: {
    id: 'admin.settings.security.identityProviders.rolesCard.customRole',
    defaultMessage: 'Custom role',
  },
  ruleN: {
    id: 'admin.settings.security.identityProviders.rolesCard.outcome.ruleN',
    defaultMessage: 'rule {number}',
  },
  verifiedDomain: {
    id: 'admin.settings.security.identityProviders.rolesCard.outcome.verifiedDomain',
    defaultMessage: 'verified domain',
  },
} as const

/**
 * The roles a rule may name, as the preview takes them. The Owner preset is
 * left out: sign-in never grants it from a rule, so a rule naming it reads as
 * a missing role.
 */
export function grantableRoles(
  roles: ReadonlyArray<{ id: string; key: string; name: string }>
): Array<{ id: string; name: string }> {
  return roles.filter((r) => r.key !== SYSTEM_ROLES.OWNER).map((r) => ({ id: r.id, name: r.name }))
}

type RuleMatch = {
  role: Role
  roleId?: string
  roleName?: string
  roleMissing?: true
  ruleIndex: number
}

export type SignInRoleOutcome =
  | { source: 'rule'; role: Role; roleId?: string; roleName?: string; ruleIndex: number }
  | { source: 'unchanged'; ruleIndex: number }
  | { source: 'domain'; role: Role }
  | { source: 'none' }

/**
 * The role sign-in gives one person: the rule they matched (from the preview,
 * which runs the production matcher), else the default role when their email
 * is at a verified domain, else nothing. A first match naming a missing role
 * stops there and changes nothing.
 */
export function signInRoleOutcome({
  ruleMatch,
  email,
  verifiedDomains,
  defaultRole,
}: {
  ruleMatch: RuleMatch | null
  email: string | null | undefined
  verifiedDomains: readonly string[]
  defaultRole: Role
}): SignInRoleOutcome {
  if (ruleMatch?.roleMissing) return { source: 'unchanged', ruleIndex: ruleMatch.ruleIndex }
  if (ruleMatch) {
    const { roleMissing: _missing, ...match } = ruleMatch
    return { source: 'rule', ...match }
  }
  if (isEmailAtDomains(email, verifiedDomains)) return { source: 'domain', role: defaultRole }
  return { source: 'none' }
}

/** "Admin (rule 1)", "Member (verified domain)" or "Portal user"; with
 *  `unsaved`, "Admin (rule 1, unsaved)" and so on. Pure, so it takes the intl
 *  of its caller rather than a hook. */
export function describeSignInRole(
  outcome: SignInRoleOutcome,
  intl: Pick<IntlShape, 'formatMessage'>,
  { unsaved = false }: { unsaved?: boolean } = {}
): string {
  // `formatMessage` does not accept `Record<string, unknown>` for its values, so
  // widen the helper only as far as the primitives its call sites actually pass
  // (a rule index number) rather than to `any`.
  const t = (
    spec: { id: string; defaultMessage: string },
    values?: Record<string, string | number>
  ) => intl.formatMessage(spec, values)
  const label = (role: Role) =>
    intl.formatMessage({ id: ROLE_PRESET_LABEL_IDS[role], defaultMessage: ROLE_PRESET_LABELS[role] })
  const note = (why: string | null) => {
    const parts = [why, unsaved ? t(ROLE_OUTCOME_TEXTS.unsaved) : null].filter(Boolean)
    return parts.length > 0 ? ` (${parts.join(', ')})` : ''
  }
  if (outcome.source === 'none') return `${label('user')}${note(null)}`
  if (outcome.source === 'unchanged') {
    return `${t(ROLE_OUTCOME_TEXTS.noChange)}${note(
      t(ROLE_OUTCOME_TEXTS.ruleMissing, { number: outcome.ruleIndex + 1 })
    )}`
  }
  const name =
    outcome.source === 'rule' && outcome.roleId
      ? (outcome.roleName ?? t(ROLE_OUTCOME_TEXTS.customRole))
      : label(outcome.role)
  return `${name}${note(
    outcome.source === 'rule'
      ? t(ROLE_OUTCOME_TEXTS.ruleN, { number: outcome.ruleIndex + 1 })
      : t(ROLE_OUTCOME_TEXTS.verifiedDomain)
  )}`
}
