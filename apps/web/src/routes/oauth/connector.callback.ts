import { createFileRoute } from '@tanstack/react-router'
import { verifyOAuthState } from '@/lib/server/auth/oauth-state'

export const Route = createFileRoute('/oauth/connector/callback')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        // TWO flows land on this one callback, told apart by the SIGNED state: the connector's
        // own workspace grant (what an admin sets up) and one PERSON's grant (what a person does
        // from Support). The state is signed, so reading `principalId` out of it is safe - a
        // caller cannot have a token written under someone else's name by editing the URL.
        const url = new URL(request.url)
        const raw = url.searchParams.get('state')
        const state = raw
          ? verifyOAuthState<{ connectorId?: string; principalId?: string }>(raw)
          : null

        if (state?.principalId) {
          const { finishConnectorUserOAuth } =
            await import('@/lib/server/domains/assistant/connectors/connector-user-tokens.oauth')
          return finishConnectorUserOAuth(request)
        }

        const { finishConnectorOAuth } =
          await import('@/lib/server/domains/assistant/connectors/oauth-provider')
        return finishConnectorOAuth(request)
      },
    },
  },
})
