/**
 * Integration settings registry (IF WO-6). ONE entry per provider drives the
 * single dynamic `$type` settings route, replacing 25 near-identical route
 * files. Each entry supplies only what varies per provider: catalog metadata,
 * brand icon, connect/disconnect actions, the not-connected setup copy, and
 * (when connected) a capability configuration panel. Everything
 * shared (the header, platform-credentials dialog, health panel, and setup
 * card chrome) lives in the route itself.
 *
 * Config panels and connection actions are `React.lazy` so opening one
 * provider's settings page never pulls the other 24 providers' panels into the
 * bundle. (Per-provider colocation of these entries into `<provider>/` happens
 * in WO-11.)
 */
import { lazy, type ComponentType, type ReactNode } from 'react'
import type { IntlShape } from 'react-intl'
import { CustomerContextConfig } from './shared/customer-context-config'
import type { IntegrationCatalogEntry } from '@/lib/shared/integration-types'
import type { NotificationChannel } from '@/components/admin/settings/integrations/shared/notification-channel-router'
import type { IntegrationHealth } from './integration-health-panel'
import { getIntegrationIcon } from './integration-ui'

// Catalogs (metadata: name/description/iconBg/docsUrl/platformCredentialFields/settingsPath).
import * as catalogs from '@/lib/shared/integration-catalog'
import { INLINE_LINK } from '@/components/admin/settings/inline-link'
import { NewTabHint } from '@/components/ui/button'

/** The `integration` object returned by `fetchIntegrationByType`. */
export interface IntegrationSettingsData {
  id: string
  status: 'active' | 'paused' | 'pending' | null
  workspaceName?: string | null
  config: Record<string, string | number | boolean | null>
  eventMappings: { id: string; eventType: string; enabled: boolean }[]
  notificationChannels?: NotificationChannel[]
  health?: IntegrationHealth
}

/** Uniform call shape for every `<Provider>ConnectionActions` component. */
export type ConnectionActionsComponent = ComponentType<{
  integrationId?: string
  isConnected: boolean
}>

export interface IntegrationSettingsEntry {
  /** Registry/type id (underscore form, e.g. `azure_devops`). */
  type: string
  /** Catalog metadata. */
  catalog: IntegrationCatalogEntry
  /** Brand icon. */
  Icon: ComponentType<{ className?: string }>
  /** Connect / disconnect (or webhook / key) actions. */
  ConnectionActions: ConnectionActionsComponent
  /**
   * Setup card copy shown when not connected. The English text is the
   * `defaultMessage`; the neighbouring `*Id` names the message key the route
   * translates it with (see `integration-detail.tsx`). `steps` is either ready
   * JSX or a factory that receives the page's intl, for the steps that run a
   * labelled element (a connect button or a link) inside their sentence.
   */
  setup: {
    titleId?: string
    title: string
    descriptionId?: string
    description: string
    steps: ReactNode[] | ((intl: IntlShape) => ReactNode[])
  }
  /** Connected-state capability configuration. */
  renderConfig?: (ctx: { integration: IntegrationSettingsData; isConnected: boolean }) => ReactNode
  /** Override the "Connected to X" workspace label (e.g. azure_devops → organizationName). */
  getWorkspaceName?: (integration: IntegrationSettingsData) => string | null | undefined
  /**
   * When true, the route skips the wrapping card and the shared health panel
   * so this config can own Connection / Health / product sections.
   */
  bareConfig?: boolean
  /**
   * The connect step needs typed input (a URL, key or token), so it renders in
   * the setup card rather than as a single header button.
   */
  connectForm?: boolean
}

// ── lazy per-provider components ────────────────────────────────────────────
// Config panels (connected state). Prop shapes differ per provider, so each is
// wired through its entry's renderConfig; the route wraps them in one Suspense.

const AsanaConfig = lazy(() =>
  import('@/integrations/asana/ui/asana-config').then((m) => ({ default: m.AsanaConfig }))
)
const AzureDevOpsConfig = lazy(() =>
  import('@/integrations/azure-devops/ui/azure-devops-config').then((m) => ({
    default: m.AzureDevOpsConfig,
  }))
)
const ClickUpConfig = lazy(() =>
  import('@/integrations/clickup/ui/clickup-config').then((m) => ({ default: m.ClickUpConfig }))
)
const DiscordConfig = lazy(() =>
  import('@/integrations/discord/ui/discord-config').then((m) => ({ default: m.DiscordConfig }))
)
const GitHubConfig = lazy(() =>
  import('@/integrations/github/ui/github-config').then((m) => ({ default: m.GitHubConfig }))
)
const GitLabConfig = lazy(() =>
  import('@/integrations/gitlab/ui/gitlab-config').then((m) => ({ default: m.GitLabConfig }))
)
const JiraConfig = lazy(() =>
  import('@/integrations/jira/ui/jira-config').then((m) => ({ default: m.JiraConfig }))
)
const LinearConfig = lazy(() =>
  import('@/integrations/linear/ui/linear-config').then((m) => ({ default: m.LinearConfig }))
)
const MakeConfig = lazy(() =>
  import('@/integrations/make/ui/make-config').then((m) => ({ default: m.MakeConfig }))
)
const MondayConfig = lazy(() =>
  import('@/integrations/monday/ui/monday-config').then((m) => ({ default: m.MondayConfig }))
)
const N8nConfig = lazy(() =>
  import('@/integrations/n8n/ui/n8n-config').then((m) => ({ default: m.N8nConfig }))
)
const NotionConfig = lazy(() =>
  import('@/integrations/notion/ui/notion-config').then((m) => ({ default: m.NotionConfig }))
)
const NtfyConfig = lazy(() =>
  import('@/integrations/ntfy/ui/ntfy-config').then((m) => ({ default: m.NtfyConfig }))
)
const ShortcutConfig = lazy(() =>
  import('@/integrations/shortcut/ui/shortcut-config').then((m) => ({ default: m.ShortcutConfig }))
)
const SlackConfig = lazy(() =>
  import('@/integrations/slack/ui/slack-config').then((m) => ({ default: m.SlackConfig }))
)
const TeamsConfig = lazy(() =>
  import('@/integrations/teams/ui/teams-config').then((m) => ({ default: m.TeamsConfig }))
)
const TrelloConfig = lazy(() =>
  import('@/integrations/trello/ui/trello-config').then((m) => ({ default: m.TrelloConfig }))
)
const ZapierConfig = lazy(() =>
  import('@/integrations/zapier/ui/zapier-config').then((m) => ({ default: m.ZapierConfig }))
)

// Connection-actions (uniform {integrationId?, isConnected} shape).
const AsanaConnectionActions = lazy(() =>
  import('@/integrations/asana/ui/asana-connection-actions').then((m) => ({
    default: m.AsanaConnectionActions,
  }))
)
const AzureDevOpsConnectionActions = lazy(() =>
  import('@/integrations/azure-devops/ui/azure-devops-connection-actions').then((m) => ({
    default: m.AzureDevOpsConnectionActions,
  }))
)
const ClickUpConnectionActions = lazy(() =>
  import('@/integrations/clickup/ui/clickup-connection-actions').then((m) => ({
    default: m.ClickUpConnectionActions,
  }))
)
const DiscordConnectionActions = lazy(() =>
  import('@/integrations/discord/ui/discord-connection-actions').then((m) => ({
    default: m.DiscordConnectionActions,
  }))
)
const FreshdeskConnectionActions = lazy(() =>
  import('@/integrations/freshdesk/ui/freshdesk-connection-actions').then((m) => ({
    default: m.FreshdeskConnectionActions,
  }))
)
const GitHubConnectionActions = lazy(() =>
  import('@/integrations/github/ui/github-connection-actions').then((m) => ({
    default: m.GitHubConnectionActions,
  }))
)
const GitLabConnectionActions = lazy(() =>
  import('@/integrations/gitlab/ui/gitlab-connection-actions').then((m) => ({
    default: m.GitLabConnectionActions,
  }))
)
const HubSpotConnectionActions = lazy(() =>
  import('@/integrations/hubspot/ui/hubspot-connection-actions').then((m) => ({
    default: m.HubSpotConnectionActions,
  }))
)
const IntercomConnectionActions = lazy(() =>
  import('@/integrations/intercom/ui/intercom-connection-actions').then((m) => ({
    default: m.IntercomConnectionActions,
  }))
)
const JiraConnectionActions = lazy(() =>
  import('@/integrations/jira/ui/jira-connection-actions').then((m) => ({
    default: m.JiraConnectionActions,
  }))
)
const LinearConnectionActions = lazy(() =>
  import('@/integrations/linear/ui/linear-connection-actions').then((m) => ({
    default: m.LinearConnectionActions,
  }))
)
const MakeConnectionActions = lazy(() =>
  import('@/integrations/make/ui/make-connection-actions').then((m) => ({
    default: m.MakeConnectionActions,
  }))
)
const MondayConnectionActions = lazy(() =>
  import('@/integrations/monday/ui/monday-connection-actions').then((m) => ({
    default: m.MondayConnectionActions,
  }))
)
const N8nConnectionActions = lazy(() =>
  import('@/integrations/n8n/ui/n8n-connection-actions').then((m) => ({
    default: m.N8nConnectionActions,
  }))
)
const NotionConnectionActions = lazy(() =>
  import('@/integrations/notion/ui/notion-connection-actions').then((m) => ({
    default: m.NotionConnectionActions,
  }))
)
const NtfyConnectionActions = lazy(() =>
  import('@/integrations/ntfy/ui/ntfy-connection-actions').then((m) => ({
    default: m.NtfyConnectionActions,
  }))
)
const SalesforceConnectionActions = lazy(() =>
  import('@/integrations/salesforce/ui/salesforce-connection-actions').then((m) => ({
    default: m.SalesforceConnectionActions,
  }))
)
const SegmentConnectionActions = lazy(() =>
  import('@/integrations/segment/ui/segment-connection-actions').then((m) => ({
    default: m.SegmentConnectionActions,
  }))
)
const ShortcutConnectionActions = lazy(() =>
  import('@/integrations/shortcut/ui/shortcut-connection-actions').then((m) => ({
    default: m.ShortcutConnectionActions,
  }))
)
const SlackConnectionActions = lazy(() =>
  import('@/integrations/slack/ui/slack-connection-actions').then((m) => ({
    default: m.SlackConnectionActions,
  }))
)
const StripeConnectionActions = lazy(() =>
  import('@/integrations/stripe/ui/stripe-connection-actions').then((m) => ({
    default: m.StripeConnectionActions,
  }))
)
const TeamsConnectionActions = lazy(() =>
  import('@/integrations/teams/ui/teams-connection-actions').then((m) => ({
    default: m.TeamsConnectionActions,
  }))
)
const TrelloConnectionActions = lazy(() =>
  import('@/integrations/trello/ui/trello-connection-actions').then((m) => ({
    default: m.TrelloConnectionActions,
  }))
)
const ZapierConnectionActions = lazy(() =>
  import('@/integrations/zapier/ui/zapier-connection-actions').then((m) => ({
    default: m.ZapierConnectionActions,
  }))
)
const ZendeskConnectionActions = lazy(() =>
  import('@/integrations/zendesk/ui/zendesk-connection-actions').then((m) => ({
    default: m.ZendeskConnectionActions,
  }))
)

/** Segment has no icon registered in `INTEGRATION_UI` (it isn't a tracker or a
 * feedback source badge) - its route renders an inline "S" glyph instead of a
 * brand icon component. We keep that glyph here as a component so it fits the
 * `Icon: ComponentType<{ className?: string }>` shape the rest of the registry
 * expects. */
function SegmentIcon({ className }: { className?: string }) {
  return (
    <span className={className} aria-hidden="true">
      S
    </span>
  )
}

/** The registry, keyed by integration type (underscore form). */
export const INTEGRATION_SETTINGS: Record<string, IntegrationSettingsEntry> = {
  asana: {
    type: 'asana',
    catalog: catalogs.asanaCatalog,
    Icon: getIntegrationIcon('asana')!,
    ConnectionActions: AsanaConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.asana.setup.title',
      title: 'Connect your Asana workspace',
      descriptionId: 'admin.settings.integrations.asana.setup.description',
      description:
        'Connect Asana to create tasks from feedback and review incoming status changes.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.asana.setup.step1',
              defaultMessage:
                'Click {connect} to authorize Quackback to create tasks in your Asana workspace.',
            },
            {
              connect: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.asana.setup.connectLabel',
                    defaultMessage: 'Connect Asana',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage({
            id: 'admin.settings.integrations.asana.setup.step2',
            defaultMessage: 'Select which project new feedback tasks should be created in.',
          })}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.asana.setup.step3',
            defaultMessage:
              'Choose which events trigger task creation. You can change these settings at any time.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <AsanaConfig
        integrationId={integration.id}
        initialConfig={integration.config}
        initialEventMappings={integration.eventMappings}
        enabled={isConnected}
      />
    ),
  },

  azure_devops: {
    type: 'azure_devops',
    connectForm: true,
    catalog: catalogs.azureDevOpsCatalog,
    Icon: getIntegrationIcon('azure_devops')!,
    ConnectionActions: AzureDevOpsConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.azureDevOps.setup.title',
      title: 'Connect Azure DevOps',
      descriptionId: 'admin.settings.integrations.azureDevOps.setup.description',
      description:
        "Connect Azure DevOps to automatically create work items from feedback posts, keeping your team's workflow in sync.",
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.azureDevOps.setup.step1',
              defaultMessage: 'Create a {link} in Azure DevOps with {scope} scope.',
            },
            {
              link: (
                <a
                  href="https://learn.microsoft.com/en-us/azure/devops/organizations/accounts/use-personal-access-tokens-to-authenticate"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={INLINE_LINK}
                >
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.azureDevOps.setup.step1.link',
                    defaultMessage: 'Personal access token',
                  })}
                  <NewTabHint />
                </a>
              ),
              scope: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.azureDevOps.setup.step1.scope',
                    defaultMessage: 'Work Items (Read & Write)',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.azureDevOps.setup.step2',
              defaultMessage:
                'Enter your organization URL and PAT below, then click {connect}. Quackback will verify access to your organization.',
            },
            {
              connect: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.azureDevOps.setup.step2.connect',
                    defaultMessage: 'Connect',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.azureDevOps.setup.step3',
            defaultMessage:
              'Select which project and work item type to use, then enable the events that should trigger work item creation.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <AzureDevOpsConfig
        integrationId={integration.id}
        initialConfig={integration.config}
        initialEventMappings={integration.eventMappings}
        enabled={isConnected}
      />
    ),
    getWorkspaceName: (integration) =>
      (integration.config.organizationName as string | undefined) ?? undefined,
  },

  clickup: {
    type: 'clickup',
    catalog: catalogs.clickupCatalog,
    Icon: getIntegrationIcon('clickup')!,
    ConnectionActions: ClickUpConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.clickup.setup.title',
      title: 'Connect your ClickUp workspace',
      descriptionId: 'admin.settings.integrations.clickup.setup.description',
      description:
        'Connect ClickUp to turn feedback into tasks and track progress directly from your workspace.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.clickup.setup.step1',
              defaultMessage:
                'Click {connect} to authorize Quackback to create tasks in your ClickUp workspace.',
            },
            {
              connect: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.clickup.setup.connectLabel',
                    defaultMessage: 'Connect ClickUp',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage({
            id: 'admin.settings.integrations.clickup.setup.step2',
            defaultMessage: 'Select a space and list where new feedback tasks should be created.',
          })}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.clickup.setup.step3',
            defaultMessage:
              'Choose which events trigger task creation. You can change these settings at any time.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <ClickUpConfig
        integrationId={integration.id}
        initialConfig={integration.config}
        initialEventMappings={integration.eventMappings}
        enabled={isConnected}
      />
    ),
  },

  discord: {
    type: 'discord',
    catalog: catalogs.discordCatalog,
    Icon: getIntegrationIcon('discord')!,
    ConnectionActions: DiscordConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.discord.setup.title',
      title: 'Connect your Discord server',
      descriptionId: 'admin.settings.integrations.discord.setup.description',
      description:
        'Connect Discord to receive notifications when users submit feedback, when statuses change, and when comments are added.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.discord.setup.step1',
              defaultMessage:
                'Click {connect} to add the Quackback bot to your Discord server.',
            },
            {
              connect: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.discord.setup.connectLabel',
                    defaultMessage: 'Connect Discord',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage({
            id: 'admin.settings.integrations.discord.setup.step2',
            defaultMessage:
              'Select which text channel notifications should be posted to. The bot needs access to the channel.',
          })}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.discord.setup.step3',
            defaultMessage:
              'Choose which events trigger notifications. You can enable or disable individual event types at any time.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <DiscordConfig
        integrationId={integration.id}
        initialConfig={integration.config}
        initialEventMappings={integration.eventMappings}
        notificationChannels={integration.notificationChannels}
        enabled={isConnected}
      />
    ),
  },

  freshdesk: {
    type: 'freshdesk',
    connectForm: true,
    catalog: catalogs.freshdeskCatalog,
    Icon: getIntegrationIcon('freshdesk')!,
    ConnectionActions: FreshdeskConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.freshdesk.setup.title',
      title: 'Connect Freshdesk',
      descriptionId: 'admin.settings.integrations.freshdesk.setup.description',
      description:
        'Connect Freshdesk to see contact details and open the customer’s Freshdesk profile.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.freshdesk.setup.step1',
              defaultMessage: 'Find your {apiKey} in your Freshdesk profile settings.',
            },
            {
              apiKey: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.freshdesk.setup.step1.apiKey',
                    defaultMessage: 'API key',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.freshdesk.setup.step2',
              defaultMessage:
                'Enter your Freshdesk subdomain and API key below, then click {save}. Quackback will verify the connection.',
            },
            {
              save: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.freshdesk.setup.step2.save',
                    defaultMessage: 'Save',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.freshdesk.setup.step3',
            defaultMessage:
              'Customer details are looked up by email when you open customer context.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <CustomerContextConfig integrationId={integration.id} enabled={isConnected} />
    ),
  },

  github: {
    type: 'github',
    catalog: catalogs.githubCatalog,
    Icon: getIntegrationIcon('github')!,
    ConnectionActions: GitHubConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.github.setup.title',
      title: 'Connect your GitHub account',
      descriptionId: 'admin.settings.integrations.github.setup.description',
      description:
        'Connect GitHub to automatically create issues from user feedback and sync statuses when issues are closed or reopened.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.github.setup.step1',
              defaultMessage:
                'Click {connect} to authorize Quackback to create issues in your GitHub repositories.',
            },
            {
              connect: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.github.setup.connectLabel',
                    defaultMessage: 'Connect GitHub',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage({
            id: 'admin.settings.integrations.github.setup.step2',
            defaultMessage: 'Select which repository new feedback issues should be created in.',
          })}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.github.setup.step3',
            defaultMessage:
              'Choose which events trigger issue creation. You can change these settings at any time.',
          })}
        </p>,
      ],
    },
    bareConfig: true,
    renderConfig: ({ integration, isConnected }) => (
      <GitHubConfig
        integrationId={integration.id}
        initialConfig={integration.config}
        initialEventMappings={integration.eventMappings}
        enabled={isConnected}
      />
    ),
  },

  gitlab: {
    type: 'gitlab',
    catalog: catalogs.gitlabCatalog,
    Icon: getIntegrationIcon('gitlab')!,
    ConnectionActions: GitLabConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.gitlab.setup.title',
      title: 'Connect GitLab',
      descriptionId: 'admin.settings.integrations.gitlab.setup.description',
      description:
        'Connect GitLab.com or a self-hosted GitLab instance to create issues from feedback and review incoming status changes.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.gitlab.setup.step1',
              defaultMessage:
                'Configure your GitLab {applicationId}. For a self-hosted instance, also set the {instanceUrl}. Register the redirect URI shown in the credentials form on your GitLab OAuth application.',
            },
            {
              applicationId: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.gitlab.setup.step1.applicationId',
                    defaultMessage: 'Application ID and Secret',
                  })}
                </span>
              ),
              instanceUrl: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.gitlab.setup.step1.instanceUrl',
                    defaultMessage: 'GitLab instance URL',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.gitlab.setup.step2',
              defaultMessage:
                'Click {connect} to authorize Quackback with your GitLab account. You will be sent to GitLab.com or your instance, depending on the URL you configured.',
            },
            {
              connect: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.gitlab.setup.connectLabel',
                    defaultMessage: 'Connect GitLab',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.gitlab.setup.step3',
            defaultMessage:
              'Select a project to create issues in, then choose which events should trigger new issues.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <GitLabConfig
        integrationId={integration.id}
        initialConfig={(integration.config ?? {}) as { channelId?: string }}
        initialEventMappings={integration.eventMappings}
        enabled={isConnected}
      />
    ),
  },

  hubspot: {
    type: 'hubspot',
    catalog: catalogs.hubspotCatalog,
    Icon: getIntegrationIcon('hubspot')!,
    ConnectionActions: HubSpotConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.hubspot.setup.title',
      title: 'Connect your HubSpot account',
      descriptionId: 'admin.settings.integrations.hubspot.setup.description',
      description:
        'Connect HubSpot to enrich feedback with CRM context like company, deal value, and lifecycle stage.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage({
            id: 'admin.settings.integrations.hubspot.setup.step1',
            defaultMessage:
              'Connect your HubSpot account to authorize read-only access to contact and deal data.',
          })}
        </p>,
        <p key="2">
          {intl.formatMessage({
            id: 'admin.settings.integrations.hubspot.setup.step2',
            defaultMessage:
              'Open customer context to look up the customer’s HubSpot profile by email.',
          })}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.hubspot.setup.step3',
            defaultMessage:
              'CRM context (company, deal value, lifecycle stage) appears alongside their feedback to help you prioritize by revenue impact.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <CustomerContextConfig integrationId={integration.id} enabled={isConnected} />
    ),
  },

  intercom: {
    type: 'intercom',
    catalog: catalogs.intercomCatalog,
    Icon: getIntegrationIcon('intercom')!,
    ConnectionActions: IntercomConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.intercom.setup.title',
      title: 'Connect your Intercom account',
      descriptionId: 'admin.settings.integrations.intercom.setup.description',
      description:
        'Connect Intercom to enrich feedback with customer context like company, plan, and tags.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage({
            id: 'admin.settings.integrations.intercom.setup.step1',
            defaultMessage:
              'Connect your Intercom account to authorize read-only access to contact data.',
          })}
        </p>,
        <p key="2">
          {intl.formatMessage({
            id: 'admin.settings.integrations.intercom.setup.step2',
            defaultMessage:
              'Open customer context to look up the customer’s Intercom profile by email.',
          })}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.intercom.setup.step3',
            defaultMessage:
              'Customer context (company, plan, tags) appears alongside their feedback to help you prioritize.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <CustomerContextConfig integrationId={integration.id} enabled={isConnected} />
    ),
  },

  jira: {
    type: 'jira',
    catalog: catalogs.jiraCatalog,
    Icon: getIntegrationIcon('jira')!,
    ConnectionActions: JiraConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.jira.setup.title',
      title: 'Connect your Jira instance',
      descriptionId: 'admin.settings.integrations.jira.setup.description',
      description:
        'Connect Jira to create issues from feedback and review incoming status changes.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.jira.setup.step1',
              defaultMessage:
                'Click {connect} to authorize Quackback to create issues in your Jira instance.',
            },
            {
              connect: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.jira.setup.connectLabel',
                    defaultMessage: 'Connect Jira',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage({
            id: 'admin.settings.integrations.jira.setup.step2',
            defaultMessage: 'Select which project and issue type to use for new feedback issues.',
          })}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.jira.setup.step3',
            defaultMessage:
              'Choose which events trigger issue creation. You can change these settings at any time.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <JiraConfig
        integrationId={integration.id}
        initialConfig={integration.config}
        initialEventMappings={integration.eventMappings}
        enabled={isConnected}
      />
    ),
  },

  linear: {
    type: 'linear',
    catalog: catalogs.linearCatalog,
    Icon: getIntegrationIcon('linear')!,
    ConnectionActions: LinearConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.linear.setup.title',
      title: 'Connect your Linear workspace',
      descriptionId: 'admin.settings.integrations.linear.setup.description',
      description:
        'Connect Linear to create issues from feedback and receive verified status updates on linked items.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.linear.setup.step1',
              defaultMessage:
                'Click {connect} to authorize Quackback to create issues in your Linear workspace.',
            },
            {
              connect: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.linear.setup.connectLabel',
                    defaultMessage: 'Connect Linear',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage({
            id: 'admin.settings.integrations.linear.setup.step2',
            defaultMessage: 'Select which team new feedback issues should be created in.',
          })}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.linear.setup.step3',
            defaultMessage:
              'Choose which events trigger issue creation. You can change these settings at any time.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <LinearConfig
        integrationId={integration.id}
        initialConfig={integration.config}
        initialEventMappings={integration.eventMappings}
        enabled={isConnected}
      />
    ),
  },

  make: {
    type: 'make',
    connectForm: true,
    catalog: catalogs.makeCatalog,
    Icon: getIntegrationIcon('make')!,
    ConnectionActions: MakeConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.make.setup.title',
      title: 'Connect Make',
      descriptionId: 'admin.settings.integrations.make.setup.description',
      description:
        'Connect Make (formerly Integromat) to trigger automation scenarios when users submit feedback, when statuses change, and when comments are added.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.make.setup.step1',
              defaultMessage: 'Create a new scenario in Make and add a {webhooks} module as the trigger.',
            },
            {
              webhooks: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.make.setup.step1.webhooks',
                    defaultMessage: 'Webhooks',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.make.setup.step2',
              defaultMessage:
                'Copy the webhook URL and paste it below, then click {save}. Quackback will send a test payload.',
            },
            {
              save: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.make.setup.step2.save',
                    defaultMessage: 'Save',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.make.setup.step3',
            defaultMessage:
              'Choose which events should trigger your scenario, then continue building in Make.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <MakeConfig
        integrationId={integration.id}
        initialEventMappings={integration.eventMappings}
        enabled={isConnected}
      />
    ),
  },

  monday: {
    type: 'monday',
    catalog: catalogs.mondayCatalog,
    Icon: getIntegrationIcon('monday')!,
    ConnectionActions: MondayConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.monday.setup.title',
      title: 'Connect Monday.com',
      descriptionId: 'admin.settings.integrations.monday.setup.description',
      description: 'Connect Monday.com to create items from feedback in your selected board.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.monday.setup.step1',
              defaultMessage: 'Configure your Monday.com {oauth} in the platform settings.',
            },
            {
              oauth: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.monday.setup.step1.oauth',
                    defaultMessage: 'OAuth credentials',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.monday.setup.step2',
              defaultMessage:
                'Click {connect} to authorize Quackback with your Monday.com workspace.',
            },
            {
              connect: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.monday.setup.connectLabel',
                    defaultMessage: 'Connect Monday.com',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.monday.setup.step3',
            defaultMessage:
              'Select a board to create items in, then choose which events should trigger new items.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <MondayConfig
        integrationId={integration.id}
        initialConfig={(integration.config ?? {}) as { boardId?: string }}
        initialEventMappings={integration.eventMappings}
        enabled={isConnected}
      />
    ),
  },

  n8n: {
    type: 'n8n',
    connectForm: true,
    catalog: catalogs.n8nCatalog,
    Icon: getIntegrationIcon('n8n')!,
    ConnectionActions: N8nConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.n8n.setup.title',
      title: 'Connect n8n',
      descriptionId: 'admin.settings.integrations.n8n.setup.description',
      description:
        'Connect n8n to trigger automated workflows when users submit feedback, when statuses change, and when comments are added.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.n8n.setup.step1',
              defaultMessage: 'Create a new workflow in n8n and add a {webhook} trigger node.',
            },
            {
              webhook: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.n8n.setup.step1.webhook',
                    defaultMessage: 'Webhook',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.n8n.setup.step2',
              defaultMessage:
                'Copy the production webhook URL and paste it below, then click {save}. Quackback will send a test payload.',
            },
            {
              save: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.n8n.setup.step2.save',
                    defaultMessage: 'Save',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.n8n.setup.step3',
            defaultMessage:
              'Choose which events should trigger your workflow, then continue building in n8n.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <N8nConfig
        integrationId={integration.id}
        initialEventMappings={integration.eventMappings}
        enabled={isConnected}
      />
    ),
  },

  notion: {
    type: 'notion',
    catalog: catalogs.notionCatalog,
    Icon: getIntegrationIcon('notion')!,
    ConnectionActions: NotionConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.notion.setup.title',
      title: 'Connect your Notion workspace',
      descriptionId: 'admin.settings.integrations.notion.setup.description',
      description:
        'Connect Notion to automatically create database items when users submit feedback. Link feedback to your product roadmap in Notion.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.notion.setup.step1',
              defaultMessage:
                'Click {connect} to authorize Quackback with your Notion workspace.',
            },
            {
              connect: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.notion.setup.connectLabel',
                    defaultMessage: 'Connect Notion',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage({
            id: 'admin.settings.integrations.notion.setup.step2',
            defaultMessage:
              'Select which database new feedback items should be created in. The database must have a Title property.',
          })}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.notion.setup.step3',
            defaultMessage:
              'Choose which events trigger new database items. You can change this at any time.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <NotionConfig
        integrationId={integration.id}
        initialConfig={integration.config}
        initialEventMappings={integration.eventMappings}
        enabled={isConnected}
      />
    ),
  },

  ntfy: {
    type: 'ntfy',
    connectForm: true,
    catalog: catalogs.ntfyCatalog,
    Icon: getIntegrationIcon('ntfy')!,
    ConnectionActions: NtfyConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.ntfy.setup.title',
      title: 'Connect ntfy',
      descriptionId: 'admin.settings.integrations.ntfy.setup.description',
      description:
        'Connect ntfy to receive instant push notifications when users submit feedback, statuses change, and comments are added.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.ntfy.setup.step1',
              defaultMessage:
                'Create a topic on {server} or your self-hosted ntfy server. Copy the full topic URL (e.g. {example}).',
            },
            {
              server: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.ntfy.setup.step1.server',
                    defaultMessage: 'ntfy.sh',
                  })}
                </span>
              ),
              example: <code className="text-xs">https://ntfy.sh/my-alerts</code>,
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.ntfy.setup.step2',
              defaultMessage:
                'Paste the topic URL below. If your topic is protected, add an access token too. Click {save}. Quackback will send a test notification to verify the channel.',
            },
            {
              save: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.ntfy.setup.step2.save',
                    defaultMessage: 'Save',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.ntfy.setup.step3',
            defaultMessage:
              'Choose which events should trigger notifications, then install the ntfy app on your devices and subscribe to your topic.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <NtfyConfig
        integrationId={integration.id}
        initialEventMappings={integration.eventMappings}
        enabled={isConnected}
      />
    ),
  },

  salesforce: {
    type: 'salesforce',
    catalog: catalogs.salesforceCatalog,
    Icon: getIntegrationIcon('salesforce')!,
    ConnectionActions: SalesforceConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.salesforce.setup.title',
      title: 'Connect Salesforce',
      descriptionId: 'admin.settings.integrations.salesforce.setup.description',
      description: 'Connect Salesforce to see customer and account details alongside feedback.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.salesforce.setup.step1',
              defaultMessage: 'Configure your Salesforce {credentials} in the platform settings.',
            },
            {
              credentials: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.salesforce.setup.step1.credentials',
                    defaultMessage: 'Connected App credentials',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.salesforce.setup.step2',
              defaultMessage: 'Click {connect} to authorize Quackback with your Salesforce org.',
            },
            {
              connect: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.salesforce.setup.connectLabel',
                    defaultMessage: 'Connect Salesforce',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.salesforce.setup.step3',
            defaultMessage:
              'Customer details are looked up by email when you open customer context.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <CustomerContextConfig integrationId={integration.id} enabled={isConnected} />
    ),
  },

  // NOTE: segment's route diverges from the standard shape in three ways,
  // preserved here: (1) no `getIntegrationIcon` entry exists for segment (it's
  // neither a tracker nor a feedback-source badge in integration-ui.tsx), so
  // its route renders an inline "S" glyph rather than a brand icon - wrapped
  // in `SegmentIcon` above to fit the `Icon` contract; (2) it has no config
  // panel and no `PlatformCredentialsDialog`/credentials button at all, just
  // connect/disconnect actions; (3) "connected" for segment covers both
  // `active` and `paused` status (same as the header's own isConnected/isPaused
  // union elsewhere, so no divergence in the shared route's rendering).
  segment: {
    type: 'segment',
    connectForm: true,
    catalog: catalogs.segmentCatalog,
    Icon: SegmentIcon,
    ConnectionActions: SegmentConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.segment.setup.title',
      title: 'Connect Segment',
      descriptionId: 'admin.settings.integrations.segment.setup.description',
      description:
        'Verify signed identify events and optionally publish segment membership changes.',
      steps: (intl) => [
        <p key="secret">
          {intl.formatMessage({
            id: 'admin.settings.integrations.segment.setup.step1',
            defaultMessage: 'Copy the signing secret from your Segment source or destination.',
          })}
        </p>,
        <p key="endpoint">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.segment.setup.step2',
              defaultMessage: 'Send identify events to {endpoint}.',
            },
            { endpoint: <code>/api/integrations/segment/identify</code> }
          )}
        </p>,
        <p key="rotate">
          {intl.formatMessage({
            id: 'admin.settings.integrations.segment.setup.step3',
            defaultMessage: 'Reconnect here whenever you rotate either secret.',
          })}
        </p>,
      ],
    },
  },

  shortcut: {
    type: 'shortcut',
    connectForm: true,
    catalog: catalogs.shortcutCatalog,
    Icon: getIntegrationIcon('shortcut')!,
    ConnectionActions: ShortcutConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.shortcut.setup.title',
      title: 'Connect your Shortcut workspace',
      descriptionId: 'admin.settings.integrations.shortcut.setup.description',
      description:
        'Connect Shortcut to create stories from feedback and review incoming status changes.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage({
            id: 'admin.settings.integrations.shortcut.setup.step1',
            defaultMessage:
              'Generate an API token from your Shortcut account settings and paste it below.',
          })}
        </p>,
        <p key="2">
          {intl.formatMessage({
            id: 'admin.settings.integrations.shortcut.setup.step2',
            defaultMessage: 'Select which project new feedback stories should be created in.',
          })}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.shortcut.setup.step3',
            defaultMessage:
              'Choose which events trigger story creation. You can change these settings at any time.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <ShortcutConfig
        integrationId={integration.id}
        initialConfig={integration.config}
        initialEventMappings={integration.eventMappings}
        enabled={isConnected}
      />
    ),
  },

  slack: {
    type: 'slack',
    catalog: catalogs.slackCatalog,
    Icon: getIntegrationIcon('slack')!,
    ConnectionActions: SlackConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.slack.setup.title',
      title: 'Connect your Slack workspace',
      descriptionId: 'admin.settings.integrations.slack.setup.description',
      description: 'Post notifications to the Slack channel you choose.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage({
            id: 'admin.settings.integrations.slack.setup.step1',
            defaultMessage: 'Authorize Quackback to post messages to your Slack workspace.',
          })}
        </p>,
        <p key="2">
          {intl.formatMessage({
            id: 'admin.settings.integrations.slack.setup.step2',
            defaultMessage:
              'Select which channel notifications should be posted to. The bot must be added to private channels before they appear in the list.',
          })}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.slack.setup.step3',
            defaultMessage:
              'Choose which events trigger notifications. You can enable or disable individual event types at any time.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <SlackConfig
        integrationId={integration.id}
        initialConfig={integration.config}
        initialEventMappings={integration.eventMappings}
        notificationChannels={integration.notificationChannels}
        enabled={isConnected}
      />
    ),
  },

  stripe: {
    type: 'stripe',
    connectForm: true,
    catalog: catalogs.stripeCatalog,
    Icon: getIntegrationIcon('stripe')!,
    ConnectionActions: StripeConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.stripe.setup.title',
      title: 'Connect Stripe',
      descriptionId: 'admin.settings.integrations.stripe.setup.description',
      description: 'Connect Stripe to find customers by email and open their billing profile.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.stripe.setup.step1',
              defaultMessage:
                'Create a {apiKey} in your Stripe dashboard with read access to Customers.',
            },
            {
              apiKey: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.stripe.setup.step1.apiKey',
                    defaultMessage: 'restricted API key',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.stripe.setup.step2',
              defaultMessage:
                'Paste the API key below and click {save}. Quackback will verify the connection.',
            },
            {
              save: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.stripe.setup.step2.save',
                    defaultMessage: 'Save',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.stripe.setup.step3',
            defaultMessage:
              'Customer data will be automatically looked up by email when new feedback is submitted.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <CustomerContextConfig integrationId={integration.id} enabled={isConnected} />
    ),
  },

  teams: {
    type: 'teams',
    catalog: catalogs.teamsCatalog,
    Icon: getIntegrationIcon('teams')!,
    ConnectionActions: TeamsConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.teams.setup.title',
      title: 'Connect Microsoft Teams',
      descriptionId: 'admin.settings.integrations.teams.setup.description',
      description:
        'Connect Microsoft Teams to receive notifications when users submit feedback, when statuses change, and when comments are added.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage({
            id: 'admin.settings.integrations.teams.setup.step1',
            defaultMessage:
              'Register Quackback in your Azure AD workspace and add the Teams bot permissions.',
          })}
        </p>,
        <p key="2">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.teams.setup.step2',
              defaultMessage:
                'Click {connect} to authorize Quackback to post to your Teams channels.',
            },
            {
              connect: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.teams.setup.connectLabel',
                    defaultMessage: 'Connect Teams',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.teams.setup.step3',
            defaultMessage:
              'Select a team and channel for notifications, then choose which events trigger messages.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <TeamsConfig
        integrationId={integration.id}
        initialConfig={integration.config}
        initialEventMappings={integration.eventMappings}
        enabled={isConnected}
      />
    ),
  },

  trello: {
    type: 'trello',
    catalog: catalogs.trelloCatalog,
    Icon: getIntegrationIcon('trello')!,
    ConnectionActions: TrelloConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.trello.setup.title',
      title: 'Connect your Trello workspace',
      descriptionId: 'admin.settings.integrations.trello.setup.description',
      description: 'Connect Trello to create cards from feedback and review incoming list changes.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage({
            id: 'admin.settings.integrations.trello.setup.step1',
            defaultMessage:
              'Create a Trello Power-Up in your workspace (optional, only needed for custom branding).',
          })}
        </p>,
        <p key="2">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.trello.setup.step2',
              defaultMessage:
                'Click {connect} to authorize Quackback to access your Trello workspace.',
            },
            {
              connect: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.trello.setup.connectLabel',
                    defaultMessage: 'Connect Trello',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.trello.setup.step3',
            defaultMessage:
              'Select which board and list new feedback cards should be created in.',
          })}
        </p>,
        <p key="4">
          {intl.formatMessage({
            id: 'admin.settings.integrations.trello.setup.step4',
            defaultMessage:
              'Choose which events trigger card creation. You can enable or disable individual event types at any time.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <TrelloConfig
        integrationId={integration.id}
        initialConfig={integration.config}
        initialEventMappings={integration.eventMappings}
        enabled={isConnected}
      />
    ),
  },

  zapier: {
    type: 'zapier',
    connectForm: true,
    catalog: catalogs.zapierCatalog,
    Icon: getIntegrationIcon('zapier')!,
    ConnectionActions: ZapierConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.zapier.setup.title',
      title: 'Connect Zapier',
      descriptionId: 'admin.settings.integrations.zapier.setup.description',
      description:
        'Connect Zapier to trigger automated workflows when users submit feedback, when statuses change, and when comments are added.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.zapier.setup.step1',
              defaultMessage:
                'Create a new Zap in Zapier and add a {webhooks} trigger with {catchHook}.',
            },
            {
              webhooks: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.zapier.setup.step1.webhooks',
                    defaultMessage: 'Webhooks by Zapier',
                  })}
                </span>
              ),
              catchHook: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.zapier.setup.step1.catchHook',
                    defaultMessage: 'Catch Hook',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="2">
          {intl.formatMessage(
            {
              id: 'admin.settings.integrations.zapier.setup.step2',
              defaultMessage:
                'Copy the webhook URL from Zapier and paste it below, then click {save}. Quackback will send a test payload.',
            },
            {
              save: (
                <span className="font-medium text-foreground">
                  {intl.formatMessage({
                    id: 'admin.settings.integrations.zapier.setup.step2.save',
                    defaultMessage: 'Save',
                  })}
                </span>
              ),
            }
          )}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.zapier.setup.step3',
            defaultMessage:
              'Choose which events should trigger your Zap, then continue building your workflow in Zapier.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <ZapierConfig
        integrationId={integration.id}
        initialEventMappings={integration.eventMappings}
        enabled={isConnected}
      />
    ),
  },

  zendesk: {
    type: 'zendesk',
    connectForm: true,
    catalog: catalogs.zendeskCatalog,
    Icon: getIntegrationIcon('zendesk')!,
    ConnectionActions: ZendeskConnectionActions,
    setup: {
      titleId: 'admin.settings.integrations.zendesk.setup.title',
      title: 'Connect your Zendesk account',
      descriptionId: 'admin.settings.integrations.zendesk.setup.description',
      description:
        'Connect Zendesk to enrich feedback with support context like organization, role, and tags.',
      steps: (intl) => [
        <p key="1">
          {intl.formatMessage({
            id: 'admin.settings.integrations.zendesk.setup.step1',
            defaultMessage:
              'Connect your Zendesk account to authorize read-only access to user data.',
          })}
        </p>,
        <p key="2">
          {intl.formatMessage({
            id: 'admin.settings.integrations.zendesk.setup.step2',
            defaultMessage:
              'Open customer context to look up the customer’s Zendesk profile by email.',
          })}
        </p>,
        <p key="3">
          {intl.formatMessage({
            id: 'admin.settings.integrations.zendesk.setup.step3',
            defaultMessage:
              'Support context (organization, role, tags) appears alongside their feedback.',
          })}
        </p>,
      ],
    },
    renderConfig: ({ integration, isConnected }) => (
      <CustomerContextConfig integrationId={integration.id} enabled={isConnected} />
    ),
  },
}

/** Look up a provider's settings entry by type (underscore form). */
export function getIntegrationSettingsEntry(type: string): IntegrationSettingsEntry | undefined {
  return INTEGRATION_SETTINGS[type]
}
