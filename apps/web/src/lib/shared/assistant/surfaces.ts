/**
 * The deploy surfaces the assistant speaks through. Per-surface instructions
 * and guidance-rule scoping key off this union; adding a surface (email, a
 * workflow step) is a new member plus a caller that passes it — no schema
 * change. Client-safe: settings UI renders the catalogue.
 */
export const ASSISTANT_SURFACES = [
  'widget',
  'email',
  'workflow_step',
  'copilot',
  'slack',
  'workspace',
] as const

export type AssistantSurface = (typeof ASSISTANT_SURFACES)[number]

/** Admin UI copy for each surface. */
export interface AssistantSurfaceCopy {
  label: string
  /** Catalog key for `label`; the settings UI formats it in place. */
  labelId?: string
  description: string
  /** Catalog key for `description`. */
  descriptionId?: string
}

export const ASSISTANT_SURFACE_LABELS: Record<AssistantSurface, AssistantSurfaceCopy> = {
  // "Slack" is a brand name: it reads the same in every locale, so it carries
  // no catalog key.
  slack: {
    label: 'Slack',
    description: 'The workspace assistant in Slack.',
    descriptionId: 'admin.assistant.surface.slack.description',
  },
  workspace: {
    label: 'Workspace',
    labelId: 'admin.assistant.surface.workspace.label',
    description: 'The workspace assistant.',
    descriptionId: 'admin.assistant.surface.workspace.description',
  },
  widget: {
    label: 'Messenger',
    labelId: 'admin.assistant.surface.messenger.label',
    description: 'Conversations started from the widget on your site or app.',
    descriptionId: 'admin.assistant.surface.messenger.description',
  },
  email: {
    label: 'Email',
    labelId: 'admin.assistant.surface.email.label',
    description: 'Conversations arriving through your support email channel.',
    descriptionId: 'admin.assistant.surface.email.description',
  },
  workflow_step: {
    label: 'Workflow step',
    labelId: 'admin.assistant.surface.workflowStep.label',
    description: 'Answers the assistant gives when a workflow hands it the conversation.',
    descriptionId: 'admin.assistant.surface.workflowStep.description',
  },
  copilot: {
    label: 'Copilot',
    description: 'The agent-facing assistant in the inbox.',
    descriptionId: 'admin.assistant.surface.copilot.description',
  },
}
