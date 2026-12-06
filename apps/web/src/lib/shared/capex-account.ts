/**
 * The Capex account number: the workspace's one custom user attribute that the agent inbox shows in the
 * contact card.
 *
 * WHY THIS MODULE EXISTS. The key is written in three places that must agree - the OIDC claim mapping in the
 * migration, the attribute definition the admin sees, and this reader - and a typo in any of them shows an
 * empty field with no error. Naming it once here makes that impossible.
 *
 * WHY THE READER IS DEFENSIVE. `user.metadata` is a TEXT column holding JSON, written by several code paths
 * (OIDC claims, the widget identify call, the CDP sync). A hand-edited or malformed value must leave the
 * inbox working, so a parse failure yields "no value" rather than throwing inside a panel.
 */

/** The attribute key, matching `user_attribute_definitions.key` and the mapped `claimPath`. */
export const CAPEX_ACCOUNT_NUMBER_KEY = 'capex_account_number'

/**
 * The Capex account number from a raw `user.metadata` string, or null when absent.
 *
 * The value is normalised to upper case: the issuer sends `S0149`, and a lower-case copy from an older row
 * should read the same rather than look like a different account.
 */
export function capexAccountNumberFrom(metadata: string | null | undefined): string | null {
  if (!metadata) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(metadata)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
  const value = (parsed as Record<string, unknown>)[CAPEX_ACCOUNT_NUMBER_KEY]
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed.toLocaleUpperCase() : null
}
