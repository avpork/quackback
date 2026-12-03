import { defineMessages } from 'react-intl'

export interface SettingsPageEntry {
  label: string
  /** Catalog key for `label`; the UI formats it in place. */
  labelId?: string
}

/**
 * The single registry of settings page labels. The settings nav, the module
 * lists and every page title read from here, so a nav label and the title of
 * the page it opens cannot differ. Keys are the page paths. It imports no
 * icons, so a label lookup does not pull the icon set into its chunk; the nav
 * takes icons from settings-page-icons.ts.
 *
 * The `label` is also each page's English default message, worded by
 * `labelId`; a page whose surface seeds the catalog formats the key, and a
 * server-built list (Ask destinations, the MCP tool) may still use the English.
 */
export const SETTINGS_PAGES = {
  // Modules
  '/admin/settings/feedback': {
    label: 'Feedback & Roadmaps',
    labelId: 'admin.settings.page.feedback',
  },
  '/admin/settings/support': { label: 'Support', labelId: 'admin.settings.page.support' },
  // Feedback & Roadmaps
  '/admin/settings/boards': { label: 'Boards', labelId: 'admin.settings.page.boards' },
  '/admin/settings/statuses': { label: 'Statuses', labelId: 'admin.settings.page.statuses' },
  '/admin/settings/tags': { label: 'Tags', labelId: 'admin.settings.page.tags' },
  '/admin/settings/moderation': {
    label: 'Moderation',
    labelId: 'admin.settings.page.moderation',
  },
  // Support
  '/admin/settings/channels': { label: 'Channels', labelId: 'admin.settings.page.channels' },
  '/admin/settings/channels/messenger': {
    label: 'Messenger',
    labelId: 'admin.settings.page.messenger',
  },
  '/admin/settings/channels/email': {
    label: 'Email',
    labelId: 'admin.settings.page.channelsEmail',
  },
  // "GitHub" reads the same in every locale, and the parity gate's allowlist
  // carries it for that reason. It still gets a key: the entry type is a union of
  // object literals, and an entry with no `labelId` narrows the whole union so that
  // `SETTINGS_PAGES[path].labelId` stops existing for every consumer.
  '/admin/settings/channels/github': {
    label: 'GitHub',
    labelId: 'admin.settings.page.github',
  },
  '/admin/settings/macros': { label: 'Macros', labelId: 'admin.settings.page.macros' },
  '/admin/settings/office-hours': {
    label: 'Office hours',
    labelId: 'admin.settings.page.officeHours',
  },
  '/admin/settings/sla': { label: 'SLA policies', labelId: 'admin.settings.page.sla' },
  '/admin/settings/ticket-types': {
    label: 'Ticket types',
    labelId: 'admin.settings.page.ticketTypes',
  },
  '/admin/settings/ticket-statuses': {
    label: 'Ticket statuses',
    labelId: 'admin.settings.page.ticketStatuses',
  },
  // Other product modules
  '/admin/settings/help-center': {
    label: 'Help Center',
    labelId: 'admin.settings.page.helpCenter',
  },
  '/admin/settings/changelog': { label: 'Changelog', labelId: 'admin.settings.page.changelog' },
  '/admin/settings/status': { label: 'Status', labelId: 'admin.settings.page.status' },
  // Workspace
  '/admin/settings/general': { label: 'General', labelId: 'admin.settings.page.general' },
  '/admin/settings/domains': { label: 'Domains', labelId: 'admin.settings.page.domains' },
  '/admin/settings/email': { label: 'Email', labelId: 'admin.settings.page.email' },
  '/admin/settings/notifications': {
    label: 'Notifications',
    labelId: 'admin.settings.page.notifications',
  },
  '/admin/settings/portal': { label: 'Portal', labelId: 'admin.settings.page.portal' },
  '/admin/settings/widget': { label: 'Widget', labelId: 'admin.settings.page.widget' },
  '/admin/settings/widget/install': {
    label: 'Install',
    labelId: 'admin.settings.page.widgetInstall',
  },
  '/admin/settings/members': {
    label: 'Members & Teams',
    labelId: 'admin.settings.page.members',
  },
  '/admin/settings/security/authentication': {
    label: 'Access & Security',
    labelId: 'admin.settings.page.security',
  },
  '/admin/settings/developers': {
    label: 'Developers',
    labelId: 'admin.settings.page.developers',
  },
  '/admin/settings/labs': { label: 'Labs', labelId: 'admin.settings.page.labs' },
  '/admin/settings/integrations': {
    label: 'Integrations',
    labelId: 'admin.settings.page.integrations',
  },
  '/admin/settings/billing': { label: 'Plan & billing', labelId: 'admin.settings.page.billing' },
  // Data
  '/admin/settings/people': { label: 'Users', labelId: 'admin.settings.page.people' },
  '/admin/settings/companies': { label: 'Companies', labelId: 'admin.settings.page.companies' },
  '/admin/settings/conversation-data': {
    label: 'Conversations',
    labelId: 'admin.settings.page.conversationData',
  },
  '/admin/settings/imports': { label: 'Imports & exports', labelId: 'admin.settings.page.imports' },
} as const satisfies Record<string, SettingsPageEntry>

export type SettingsPagePath = keyof typeof SETTINGS_PAGES

const automationMessages = defineMessages({
  agent: { id: 'automation.nav.agent', defaultMessage: 'Agent' },
  copilot: { id: 'automation.nav.copilot', defaultMessage: 'Copilot' },
  connectors: { id: 'automation.nav.connectors', defaultMessage: 'Connectors' },
  skills: { id: 'automation.nav.skills', defaultMessage: 'Skills' },
  workflows: { id: 'automation.nav.workflows', defaultMessage: 'Workflows' },
})

/**
 * The AI & Automation pages, which are settings pages too. Their labels are
 * messages, so the page title is translated; the settings nav shows each
 * message's default text.
 */
export const AUTOMATION_PAGES = {
  '/admin/settings/agent': automationMessages.agent,
  '/admin/settings/copilot': automationMessages.copilot,
  '/admin/settings/connectors': automationMessages.connectors,
  '/admin/settings/skills': automationMessages.skills,
  '/admin/settings/workflows': automationMessages.workflows,
} as const

export type AutomationPagePath = keyof typeof AUTOMATION_PAGES

export function settingsPageLabel(path: SettingsPagePath): string {
  const page = SETTINGS_PAGES[path]
  if (!page) throw new Error(`No settings page registered for ${path}`)
  return page.label
}
