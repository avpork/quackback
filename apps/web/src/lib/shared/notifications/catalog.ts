/**
 * Notification catalog
 *
 * Client-safe metadata describing every `NotificationType` — label, group,
 * and which settings surface(s) should render a row for it. Consumed by the
 * notification-preferences UI to render grouped, per-surface settings tabs.
 *
 * The `NotificationType` import is type-only and erased at compile time, so
 * importing it here does not pull the server domain module into the client
 * bundle.
 */
import type { NotificationType } from '@/lib/server/domains/notifications/notification.types'

export type NotificationChannel = 'inApp' | 'email' | 'push'

export const NOTIFICATION_CHANNELS: readonly NotificationChannel[] = ['inApp', 'email', 'push']

export type NotificationGroup = 'feedback' | 'support' | 'changelog'

export interface NotificationTypeMeta {
  type: NotificationType
  /** Short human label, e.g. "New comment". */
  label: string
  /** Catalog key for `label`; the settings UI formats it in place. */
  labelId?: string
  /** One-line description for settings rows. */
  description?: string
  /** Catalog key for `description`. */
  descriptionId?: string
  group: NotificationGroup
  /** Which settings surface(s) show this row. */
  surfaces: ('admin' | 'portal')[]
  /**
   * The channels this type is actually delivered on, when not every one.
   * Settings render a switch only for these, so nobody toggles a channel that
   * nothing sends. Omitted means in-app and email.
   */
  channels?: readonly NotificationChannel[]
}

const EMAIL_ONLY: readonly NotificationChannel[] = ['email']

/** Whether a type is ever delivered on `channel`. */
export function deliversOn(meta: NotificationTypeMeta, channel: NotificationChannel): boolean {
  return meta.channels ? meta.channels.includes(channel) : true
}

export const NOTIFICATION_CATALOG: readonly NotificationTypeMeta[] = [
  // Feedback
  {
    type: 'post_status_changed',
    label: 'Status changed',
    labelId: 'admin.notifications.type.statusChanged.label',
    description: 'A post you follow changes status',
    descriptionId: 'admin.notifications.type.statusChanged.description',
    group: 'feedback',
    surfaces: ['admin', 'portal'],
  },
  {
    type: 'comment_created',
    label: 'New comment',
    labelId: 'admin.notifications.type.newComment.label',
    description: 'Someone comments on a post you follow',
    descriptionId: 'admin.notifications.type.newComment.description',
    group: 'feedback',
    surfaces: ['admin', 'portal'],
  },
  {
    type: 'post_mentioned',
    label: 'Mentioned in a post',
    labelId: 'admin.notifications.type.postMention.label',
    description: 'Someone @-mentions you in a post',
    descriptionId: 'admin.notifications.type.postMention.description',
    group: 'feedback',
    surfaces: ['admin', 'portal'],
  },
  {
    type: 'comment_mentioned',
    label: 'Mentioned in a comment',
    labelId: 'admin.notifications.type.commentMention.label',
    description: 'Someone @-mentions you in a comment',
    descriptionId: 'admin.notifications.type.commentMention.description',
    group: 'feedback',
    surfaces: ['admin', 'portal'],
  },
  {
    type: 'post_moderated',
    label: 'Post reviewed',
    labelId: 'admin.notifications.type.postModerated.label',
    description: 'The team publishes or declines a post or comment you wrote',
    descriptionId: 'admin.notifications.type.postModerated.description',
    group: 'feedback',
    surfaces: ['portal'],
  },
  {
    type: 'post_owner_assigned',
    label: 'Post assigned',
    labelId: 'admin.notifications.type.postAssigned.label',
    description: 'A post is assigned to you',
    descriptionId: 'admin.notifications.type.postAssigned.description',
    group: 'feedback',
    surfaces: ['admin'],
  },
  // Support
  {
    type: 'chat_message',
    label: 'New message',
    labelId: 'admin.notifications.type.newMessage.label',
    description: 'A new message arrives in a conversation you follow',
    descriptionId: 'admin.notifications.type.newMessage.description',
    group: 'support',
    surfaces: ['admin'],
  },
  {
    type: 'conversation_assigned',
    label: 'Conversation assigned',
    labelId: 'admin.notifications.type.conversationAssigned.label',
    description: 'A conversation is assigned to you or your team',
    descriptionId: 'admin.notifications.type.conversationAssigned.description',
    group: 'support',
    surfaces: ['admin'],
  },
  {
    type: 'chat_mention',
    label: 'Mentioned in a conversation',
    labelId: 'admin.notifications.type.conversationMention.label',
    description: 'Someone @-mentions you in a conversation',
    descriptionId: 'admin.notifications.type.conversationMention.description',
    group: 'support',
    surfaces: ['admin'],
  },
  {
    type: 'assistant_handed_off',
    label: 'AI handed off to you',
    labelId: 'admin.notifications.type.assistantHandedOff.label',
    description: 'The AI assistant hands a conversation to the human inbox',
    descriptionId: 'admin.notifications.type.assistantHandedOff.description',
    group: 'support',
    surfaces: ['admin'],
  },
  {
    type: 'ticket_status_changed',
    label: 'Ticket status changed',
    labelId: 'admin.notifications.type.ticketStatusChanged.label',
    description: 'A ticket you own changes status',
    descriptionId: 'admin.notifications.type.ticketStatusChanged.description',
    group: 'support',
    surfaces: ['admin', 'portal'],
  },
  {
    type: 'ticket_assigned',
    label: 'Ticket assigned',
    labelId: 'admin.notifications.type.ticketAssigned.label',
    description: 'A ticket is assigned to you or your team',
    descriptionId: 'admin.notifications.type.ticketAssigned.description',
    group: 'support',
    surfaces: ['admin'],
  },
  {
    type: 'ticket_replied',
    label: 'Ticket replies',
    labelId: 'admin.notifications.type.ticketReplied.label',
    description: 'A ticket you follow receives a reply',
    descriptionId: 'admin.notifications.type.ticketReplied.description',
    group: 'support',
    surfaces: ['admin', 'portal'],
  },
  {
    type: 'ticket_note_added',
    label: 'Ticket internal notes',
    labelId: 'admin.notifications.type.ticketNoteAdded.label',
    description: 'A ticket you follow gets an internal note',
    descriptionId: 'admin.notifications.type.ticketNoteAdded.description',
    group: 'support',
    surfaces: ['admin'],
  },
  {
    type: 'ticket_external_status_changed',
    label: 'Linked issue updates',
    labelId: 'admin.notifications.type.linkedIssueUpdates.label',
    description: 'A tracker issue linked to a ticket you follow changes status',
    descriptionId: 'admin.notifications.type.linkedIssueUpdates.description',
    group: 'support',
    surfaces: ['admin'],
  },
  {
    type: 'ticket_created',
    label: 'Ticket received',
    labelId: 'admin.notifications.type.ticketReceived.label',
    description: 'Confirmation when we receive your ticket',
    descriptionId: 'admin.notifications.type.ticketReceived.description',
    group: 'support',
    surfaces: ['portal'],
    channels: EMAIL_ONLY,
  },
  {
    type: 'sla_warning',
    label: 'SLA breach warning',
    labelId: 'admin.notifications.type.slaWarning.label',
    description: 'An SLA clock you own is approaching breach',
    descriptionId: 'admin.notifications.type.slaWarning.description',
    group: 'support',
    surfaces: ['admin'],
    channels: EMAIL_ONLY,
  },
  {
    type: 'sla_breach',
    label: 'SLA breached',
    labelId: 'admin.notifications.type.slaBreached.label',
    description: 'An SLA clock you own has breached',
    descriptionId: 'admin.notifications.type.slaBreached.description',
    group: 'support',
    surfaces: ['admin'],
    channels: EMAIL_ONLY,
  },
  {
    type: 'sending_domain_live',
    label: 'Sending domain verified',
    labelId: 'admin.notifications.type.sendingDomainVerified.label',
    description: 'A sending domain is verified and ready to send',
    descriptionId: 'admin.notifications.type.sendingDomainVerified.description',
    group: 'support',
    surfaces: ['admin'],
  },
  {
    type: 'sending_domain_needs_attention',
    label: 'Sending domain needs attention',
    labelId: 'admin.notifications.type.sendingDomainNeedsAttention.label',
    description: 'A sending domain stops verifying, so its email comes from your default address',
    descriptionId: 'admin.notifications.type.sendingDomainNeedsAttention.description',
    group: 'support',
    surfaces: ['admin'],
  },
  {
    type: 'domain_needs_attention',
    label: 'Domain needs attention',
    labelId: 'admin.notifications.type.domainNeedsAttention.label',
    description: "A domain's verification record is missing, or it stopped verifying",
    descriptionId: 'admin.notifications.type.domainNeedsAttention.description',
    group: 'support',
    surfaces: ['admin'],
  },
  // Changelog
  {
    type: 'changelog_published',
    label: 'Changelog published',
    labelId: 'admin.notifications.type.changelogPublished.label',
    description: 'A new changelog entry is published',
    descriptionId: 'admin.notifications.type.changelogPublished.description',
    group: 'changelog',
    surfaces: ['admin', 'portal'],
  },
  {
    type: 'status_incident',
    label: 'Status incident',
    labelId: 'admin.notifications.type.statusIncident.label',
    description: 'A status incident or maintenance window is posted',
    descriptionId: 'admin.notifications.type.statusIncident.description',
    group: 'changelog',
    surfaces: ['admin', 'portal'],
  },
]

/** Filters the catalog down to the rows a given settings surface should render. */
export function catalogForSurface(surface: 'admin' | 'portal'): NotificationTypeMeta[] {
  return NOTIFICATION_CATALOG.filter((meta) => meta.surfaces.includes(surface))
}

/** Buckets catalog entries by group, e.g. for rendering grouped settings tabs. */
export function catalogByGroup(
  metas: readonly NotificationTypeMeta[] = NOTIFICATION_CATALOG
): Record<NotificationGroup, NotificationTypeMeta[]> {
  const grouped: Record<NotificationGroup, NotificationTypeMeta[]> = {
    feedback: [],
    support: [],
    changelog: [],
  }
  for (const meta of metas) {
    grouped[meta.group].push(meta)
  }
  return grouped
}
