import { createFileRoute } from '@tanstack/react-router'
import { Suspense, lazy } from 'react'
import { AreaMessages } from '@/components/shared/area-messages'
import { DEFAULT_LOCALE, seedAreaMessages } from '@/lib/shared/i18n'

/**
 * A person's own connections to the workspace's AI connectors.
 *
 * The loader fetches the list server-side, the same way the sibling settings pages do, so the page
 * arrives with its state rather than flashing "not connected" before a client request resolves.
 * Open to any signed-in person, including a portal user - the server function writes the token
 * under the session's own principal, so there is nothing here to gate on a team permission.
 */
export const Route = createFileRoute('/_portal/settings/connections')({
  loader: async ({ context }) => {
    const { listMyConnectorAuthorizationsFn } =
      await import('@/lib/server/functions/connector-user-authorizations')
    const [{ connectors }, messages] = await Promise.all([
      listMyConnectorAuthorizationsFn(),
      // Its OWN area, not `settings`: these strings belong to this page alone, and seeding the
      // shared settings area would ship them in the catalog every page loads.
      seedAreaMessages(context.acceptLanguageLocale ?? DEFAULT_LOCALE, 'myConnections'),
    ])
    return { connectors, messages }
  },
  component: ConnectionsPage,
})

const MyConnectorConnections = lazy(() =>
  import('@/components/settings/connections/my-connector-connections').then((mod) => ({
    default: mod.MyConnectorConnections,
  }))
)

function ConnectionsPage() {
  const { connectors, messages } = Route.useLoaderData()
  return (
    <AreaMessages area="myConnections" messages={messages}>
      <Suspense fallback={null}>
        <MyConnectorConnections connectors={connectors} />
      </Suspense>
    </AreaMessages>
  )
}
