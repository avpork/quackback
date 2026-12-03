/**
 * Guidance-rule categories. Purely a grouping/labeling catalogue for the admin
 * guidance-rules UI (and future prompt-assembly reasoning about rule intent);
 * it does not change how a rule is matched or folded into a prompt.
 * Client-safe: the settings UI renders the
 * catalogue directly.
 */
export const ASSISTANT_GUIDANCE_CATEGORIES = [
  'communication_style',
  'context_clarification',
  'content_sources',
  'spam',
  'other',
] as const

export type AssistantGuidanceCategory = (typeof ASSISTANT_GUIDANCE_CATEGORIES)[number]

/** Admin UI copy for each category, in catalogue/display order. */
export interface GuidanceCategoryCopy {
  label: string
  /** Catalog key for `label`; the admin UI formats it in place. */
  labelId?: string
  description: string
  /** Catalog key for `description`. */
  descriptionId?: string
}

export const ASSISTANT_GUIDANCE_CATEGORY_LABELS: Record<
  AssistantGuidanceCategory,
  GuidanceCategoryCopy
> = {
  communication_style: {
    label: 'Communication style',
    labelId: 'admin.assistant.guidanceCategory.communicationStyle.label',
    description: 'Tone, voice, and formatting the assistant should use when it replies.',
    descriptionId: 'admin.assistant.guidanceCategory.communicationStyle.description',
  },
  context_clarification: {
    label: 'Context and clarification',
    labelId: 'admin.assistant.guidanceCategory.contextClarification.label',
    description: 'When to ask a follow-up question instead of guessing what the visitor means.',
    descriptionId: 'admin.assistant.guidanceCategory.contextClarification.description',
  },
  content_sources: {
    label: 'Content and sources',
    labelId: 'admin.assistant.guidanceCategory.contentSources.label',
    description: 'Which sources to trust, cite, or avoid when answering.',
    descriptionId: 'admin.assistant.guidanceCategory.contentSources.description',
  },
  spam: {
    label: 'Spam',
    labelId: 'admin.assistant.guidanceCategory.spam.label',
    description: 'How to recognize and handle spam, abuse, or off-topic messages.',
    descriptionId: 'admin.assistant.guidanceCategory.spam.description',
  },
  other: {
    label: 'Other',
    labelId: 'admin.assistant.guidanceCategory.other.label',
    description: 'Anything that does not fit the categories above.',
    descriptionId: 'admin.assistant.guidanceCategory.other.description',
  },
}
