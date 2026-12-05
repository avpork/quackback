import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  disconnectMyConnectorFn,
  startMyConnectorAuthorizationFn,
} from '@/lib/server/functions/connector-user-authorizations'

/**
 * A person's own authorization of a workspace connector.
 *
 * The query is not cached here on purpose: this list is small (the workspace's OAuth connectors),
 * it is only read on one settings page, and a stale entry would tell a person they are connected
 * when the row has since been removed. The page loads it in its route loader instead; these
 * mutations only invalidate so a return from the OAuth redirect shows the new state.
 */
const MY_AUTHORIZATIONS_KEY = ['my-connector-authorizations'] as const

export function useStartMyConnectorAuthorization() {
  return useMutation({
    // Returns the URL the browser must open; the caller navigates, because the remote server's
    // login page has to be shown by the browser, not fetched.
    mutationFn: (connectorId: string) => startMyConnectorAuthorizationFn({ data: { connectorId } }),
  })
}

export function useDisconnectMyConnector() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (connectorId: string) => disconnectMyConnectorFn({ data: { connectorId } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MY_AUTHORIZATIONS_KEY })
    },
  })
}
