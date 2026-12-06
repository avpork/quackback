/**
 * Pure finalization of a bound identity: name synthesis, email normalisation,
 * and the missing-email / placeholder outcome. Random minting stays server-only.
 */

import type { JsonValue } from './json'
import { getClaimByPath } from './oidc-claim-mapping'
import { shortenPersonName } from './person-name'
import type { BindingState, FieldProvenance, ResolveWarning } from './sso-claim-binder'

export type ProfileOutcomeKind =
  'identity' | 'missing_id' | 'missing_email' | 'placeholder_required'

export type ProfileOutcome = {
  kind: ProfileOutcomeKind
  id?: string
  email?: string
  name?: string
  /** The handle the account is named from when the provider sends no name. */
  username?: string
  /** The avatar URL the binder resolved, an http(s) URL. */
  image?: string
  nameSynthesized: boolean
  emailVerified: boolean
  placeholderEmail: boolean
  provenance: Partial<Record<'id' | 'email' | 'name' | 'image', FieldProvenance>>
  acceptedClaims: Record<string, JsonValue>
  warnings: readonly ResolveWarning[]
}

function usableClaim(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

/**
 * Turn a subject into something printable. Subjects are opaque and often
 * structured (`ACCOUNT:REGION:2119123456`), and some providers put an email
 * address there — which must not become a display name, because display names
 * are published on posts and comments.
 */
function readableFromSubject(subject: string): string {
  const withoutAddress = subject.includes('@') ? subject.split('@')[0] : subject
  const cleaned = withoutAddress
    .replace(/[^\p{L}\p{N}-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[-\s]+|[-\s]+$/g, '')
    .slice(0, 60)
  return cleaned || 'Member'
}

function nameFromSubject(subject: string): string {
  return readableFromSubject(usableClaim(subject) ?? '')
}

/**
 * The handle the claims carry: the mapped username claim alone when one is
 * mapped, else `preferred_username`, then `nickname`. Trimmed; blank is none.
 *
 * A mapped claim replaces the two standard ones rather than joining them: the
 * admin named the claim that holds the handle, so a same-named standard claim
 * from the provider is not a better guess.
 */
export function usernameFrom(
  claims: Record<string, unknown>,
  usernameClaim?: string
): string | undefined {
  return usernameClaim
    ? usableClaim(getClaimByPath(claims, usernameClaim))
    : (usableClaim(claims.preferred_username) ?? usableClaim(claims.nickname))
}

/**
 * A display name from the claims, falling back to the subject. Ordered by how
 * deliberately the person chose it: a handle they set, then a nickname, then
 * whatever can be read out of the identifier.
 */
export function synthesizeName(
  claims: Record<string, unknown>,
  subject: string,
  usernameClaim?: string
): string {
  return usernameFrom(claims, usernameClaim) ?? nameFromSubject(subject)
}

/**
 * Every name sign-up could have generated for this account: the synthesized
 * name, and the subject-only name it falls back to. A stored name equal to one
 * of these was never typed by a person, so profile sync may replace it.
 */
export function generatedNames(
  claims: Record<string, unknown>,
  subject: string,
  usernameClaim?: string
): string[] {
  return [...new Set([synthesizeName(claims, subject, usernameClaim), nameFromSubject(subject)])]
}

/** Matches Better-Auth genericOAuth's stored-email lowercase. */
export function normalizeBoundEmail(email: string): string {
  return email.toLowerCase()
}

export type ProfileFinalizationInput = Pick<
  BindingState,
  'identity' | 'acceptedClaims' | 'warnings' | 'provenance'
>

export function finalizeProfileOutcome(
  bound: ProfileFinalizationInput,
  opts: { allowMissingEmail: boolean; usernameClaim?: string }
): ProfileOutcome {
  const { identity, acceptedClaims, warnings, provenance } = bound
  const username = usernameFrom(acceptedClaims, opts.usernameClaim)
  const base = {
    ...(username ? { username } : {}),
    ...(identity.image ? { image: identity.image } : {}),
    provenance: provenance ?? {},
    acceptedClaims: acceptedClaims as Record<string, JsonValue>,
    warnings: warnings ?? [],
  }
  if (!identity.id) {
    return {
      ...base,
      kind: 'missing_id',
      nameSynthesized: false,
      emailVerified: false,
      placeholderEmail: false,
    }
  }
  const name = identity.name ?? synthesizeName(acceptedClaims, identity.id, opts.usernameClaim)
  const nameSynthesized = identity.name === undefined
  // THE WORKSPACE'S NAME RULE, applied at the one point where the stored name is decided.
  //
  // A provider sends "Фамилия Имя Отчество"; the business shows people as "<Имя> Ф." (see person-name.ts).
  // Doing it HERE rather than in a later cleanup means a new sign-up arrives already correct, and it covers
  // every caller at once: production sign-in, the admin mapping preview, and the connection test all read
  // the name they should expect to be stored.
  //
  // `nameSynthesized` is deliberately computed from `identity.name` BEFORE the shortening: a name the
  // provider sent is still provider-set after the rule touches it, and profile sync relies on that
  // distinction to know which values it may refresh. The rule is idempotent, so a caller that already
  // shortened the name is unaffected.
  const displayName = shortenPersonName(name)
  if (!identity.email) {
    return {
      ...base,
      kind: opts.allowMissingEmail ? 'placeholder_required' : 'missing_email',
      id: identity.id,
      name: displayName,
      nameSynthesized,
      emailVerified: false,
      placeholderEmail: opts.allowMissingEmail,
    }
  }
  return {
    ...base,
    kind: 'identity',
    id: identity.id,
    email: normalizeBoundEmail(identity.email),
    name: displayName,
    nameSynthesized,
    emailVerified: identity.emailVerified,
    placeholderEmail: false,
  }
}
