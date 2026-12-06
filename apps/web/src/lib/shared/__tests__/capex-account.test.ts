/**
 * The Capex account number reader.
 *
 * The value arrives from an identity provider as a claim and is stored in `user.metadata`, a TEXT column that
 * several code paths write: the OIDC claim mapping, the widget identify call, the CDP sync. So the reader is
 * tested against the shapes those paths actually produce, and against the malformed ones a hand edit can
 * leave behind - a throw here would take down the agent inbox panel.
 */
import { describe, expect, it } from 'vitest'
import { CAPEX_ACCOUNT_NUMBER_KEY, capexAccountNumberFrom } from '@/lib/shared/capex-account'

/** The metadata a sign-in writes for a Cassandra trader: {"capex_account_number":"S0149"}. */
const meta = (value: unknown) => JSON.stringify({ [CAPEX_ACCOUNT_NUMBER_KEY]: value })

describe('capexAccountNumberFrom', () => {
  it('reads the number from a stored metadata document', () => {
    expect(capexAccountNumberFrom(meta('S0149'))).toBe('S0149')
  })

  it('accepts the other shapes the issuer sends, letters beyond S and other series letters', () => {
    expect(capexAccountNumberFrom(meta('L0261'))).toBe('L0261')
    expect(capexAccountNumberFrom(meta('K0214'))).toBe('K0214')
    expect(capexAccountNumberFrom(meta('P0213'))).toBe('P0213')
  })

  it('trims surrounding whitespace, which a copied value can carry', () => {
    expect(capexAccountNumberFrom(meta('  S0149  '))).toBe('S0149')
  })

  it('upper-cases a lower-case value, so it reads as the same account', () => {
    expect(capexAccountNumberFrom(meta('s0149'))).toBe('S0149')
    expect(capexAccountNumberFrom(meta('s0149'.replace('s', 'S')))).toBe('S0149')
  })

  it('leaves any other attribute in the same document alone', () => {
    const metadata = JSON.stringify({
      [CAPEX_ACCOUNT_NUMBER_KEY]: 'S0149',
      _onboarding: { done: true },
      plan: 'pro',
    })
    expect(capexAccountNumberFrom(metadata)).toBe('S0149')
  })

  it('reads through an internal underscore key sitting beside it', () => {
    const metadata = JSON.stringify({
      _externalUserId: 'ext-1',
      [CAPEX_ACCOUNT_NUMBER_KEY]: 'S0117',
    })
    expect(capexAccountNumberFrom(metadata)).toBe('S0117')
  })

  // Absent, so the panel's row must render nothing at all rather than an empty label.
  it.each([
    ['null metadata', null],
    ['undefined metadata', undefined],
    ['empty string', ''],
    ['empty object', '{}'],
    ['the key absent', JSON.stringify({ plan: 'pro' })],
    ['the key null', meta(null)],
    ['the key an empty string', meta('')],
    ['the key only whitespace', meta('   ')],
    ['the key a number', meta(123)],
    ['the key a boolean', meta(true)],
    ['an array instead of an object', JSON.stringify([{ [CAPEX_ACCOUNT_NUMBER_KEY]: 'S0149' }])],
    ['a JSON scalar', JSON.stringify('S0149')],
    ['malformed JSON', '{"capex_account_number":'],
    ['a bare word', 'S0149'],
  ])('returns null for %s', (_label, metadata) => {
    expect(capexAccountNumberFrom(metadata as string | null | undefined)).toBeNull()
  })

  it('does not mistake a differently-cased key for the attribute', () => {
    // The camelCase duplicate definition was deleted (see drizzle/0327); a row that still carried its key
    // must not read as the snake_case attribute.
    expect(capexAccountNumberFrom(JSON.stringify({ CapexAccountNumber: 'S0149' }))).toBeNull()
  })

  it('exposes the key it reads, so the definition and the claim mapping cannot drift from it', () => {
    expect(CAPEX_ACCOUNT_NUMBER_KEY).toBe('capex_account_number')
  })
})
