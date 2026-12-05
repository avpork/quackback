// @vitest-environment happy-dom
/**
 * /settings/connections is where a PERSON connects their own account to the workspace's AI
 * connector.
 *
 * Two properties are worth pinning, and both are load-bearing:
 *
 *   1. ANY signed-in person may open it. A portal user holds no team authority and cannot even
 *      create an API key, yet they are exactly who needs this - the connector answers with the
 *      token of whoever asks. Gating the page on a team role would make it unreachable by the
 *      people it exists for, which is the flaw this page was built to fix.
 *
 *   2. The page never names a principal in a request. The token is written under the session's own
 *      principal by the server function, so a caller cannot reach somebody else's authorization
 *      through it. The test asserts the page's only arguments are connector ids - if a principal
 *      ever appears in a call, this fails.
 */
import { afterEach, describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, render, screen } from '@testing-library/react'
import { IntlProvider } from 'react-intl'

vi.mock('@tanstack/react-router', () => ({
  createFileRoute:
    () =>
    <T extends object>(options: T) => ({ ...options }),
  useRouterState: () => '/settings/connections',
  useHydrated: () => true,
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}))
vi.mock('@/lib/server/functions/connector-user-authorizations', () => ({
  listMyConnectorAuthorizationsFn: vi.fn(async () => ({ connectors: [] })),
  startMyConnectorAuthorizationFn: vi.fn(),
  disconnectMyConnectorFn: vi.fn(),
}))
vi.mock('@/components/settings/connections/my-connector-connections', () => ({
  MyConnectorConnections: () => null,
}))

const { Route } = await import('../settings.connections')
const { SettingsNav } = await import('@/components/settings/settings-nav')

type Loader = (args: {
  context: { userRole?: string | null; acceptLanguageLocale?: string }
}) => Promise<unknown>

afterEach(cleanup)

describe('/settings/connections', () => {
  /**
   * The whole point of the page: it must load for a plain portal user. `api-keys` redirects that
   * role away; this one must not, and asserting the contrast is what keeps the two from being
   * conflated later.
   */
  it.each(['user', 'member', 'admin', null])(
    'loads for %s rather than redirecting them away',
    async (userRole) => {
      const loader = (Route as unknown as { loader: Loader }).loader
      await expect(loader({ context: { userRole } })).resolves.toMatchObject({ connectors: [] })
    }
  )

  it('appears in the settings nav for every signed-in person', () => {
    render(
      <IntlProvider locale="en">
        <SettingsNav />
      </IntlProvider>
    )
    // Not conditional on a team role, unlike the API keys tab.
    expect(screen.getByText('Connections')).toBeTruthy()
  })
})

describe('the self-service functions take no principal from the caller', () => {
  /**
   * A SOURCE-LEVEL assertion, deliberately: the module is mocked above, so calling the functions
   * here would only verify the mock. Reading the file proves the real property - neither a
   * principal id nor a principal type is ever read out of the request. The token is written under
   * the principal taken from the session, which is what makes the page safe for anyone to use: it
   * cannot be pointed at somebody else's authorization.
   */
  const source = readFileSync(
    // Four levels up from `src/routes/_portal/__tests__` lands on `src/`, so the server-function
    // file sits under `lib/` from there - NOT `../../../../lib` as first written, which resolved
    // to `apps/web/lib` and would have failed at read time.
    resolve(
      import.meta.dirname,
      '../../../../src/lib/server/functions/connector-user-authorizations.ts'
    ),
    'utf8'
  )

  it('never reads a principal from the request body', () => {
    // The validators accept a connector id only.
    const validators = source.match(/\.validator\([^)]*\)/g) ?? []
    expect(validators.length).toBeGreaterThan(0)
    for (const v of validators) {
      expect(v).toContain('connectorId')
      expect(v).not.toMatch(/principal/i)
    }
    // And the session is the only source of the acting principal.
    expect(source).toMatch(/auth\.principal\.id/)
    expect(source).not.toMatch(/data\.principal/i)
  })
})
