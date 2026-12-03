export type PlanUsageLine = {
  key: string
  label: string
  /** Catalog key for `label`; the usage card formats it in place. */
  labelId?: string
  used: number
  limit: number | null
}

export function formatUsageLine(line: PlanUsageLine): string {
  if (line.limit == null) return `${line.used} ${line.label}`
  return `${line.used} of ${line.limit} ${line.label}`
}

export function finiteUsageLines(lines: PlanUsageLine[]): PlanUsageLine[] {
  return lines.filter((line) => line.limit != null)
}

/** Finite quotas the usage card can show, in display order. */
const USAGE_QUOTAS = [
  { key: 'maxBoards', label: 'boards', labelId: 'admin.settings.billing.usage.quota.boards' },
  { key: 'maxPosts', label: 'posts', labelId: 'admin.settings.billing.usage.quota.posts' },
  {
    key: 'maxTeamSeats',
    label: 'team seats',
    labelId: 'admin.settings.billing.usage.quota.teamSeats',
  },
  {
    key: 'maxStatusComponents',
    label: 'status components',
    labelId: 'admin.settings.billing.usage.quota.statusComponents',
  },
  {
    key: 'maxCustomRoles',
    label: 'custom roles',
    labelId: 'admin.settings.billing.usage.quota.customRoles',
  },
  {
    key: 'maxSendingDomains',
    label: 'sending domains',
    labelId: 'admin.settings.billing.usage.quota.sendingDomains',
  },
  {
    key: 'maxInboundEmailAddresses',
    label: 'inbound email addresses',
    labelId: 'admin.settings.billing.usage.quota.inboundEmailAddresses',
  },
  {
    key: 'maxHelpCenterLocales',
    label: 'help center languages',
    labelId: 'admin.settings.billing.usage.quota.helpCenterLanguages',
  },
  {
    key: 'maxStatusSubscribers',
    label: 'status subscribers',
    labelId: 'admin.settings.billing.usage.quota.statusSubscribers',
  },
  {
    key: 'aiTokensPerMonth',
    label: 'AI tokens this month',
    labelId: 'admin.settings.billing.usage.quota.aiTokens',
  },
  { key: 'emailsPerMonth', label: 'emails', labelId: 'admin.settings.billing.usage.quota.emails' },
  {
    key: 'apiRequestsPerMonth',
    label: 'API requests',
    labelId: 'admin.settings.billing.usage.quota.apiRequests',
  },
] as const

type UsageKey = (typeof USAGE_QUOTAS)[number]['key']

/**
 * Usage against each quota, one line per key. A missing usage count reads as
 * zero and a missing limit reads as unlimited. Callers that render the card
 * filter out unlimited lines with {@link finiteUsageLines}.
 */
export function planUsageLines(
  limits: Partial<Record<UsageKey, number | null>>,
  used: Partial<Record<UsageKey, number>>
): PlanUsageLine[] {
  return USAGE_QUOTAS.map(({ key, label, labelId }) => ({
    key,
    label,
    labelId,
    used: used[key] ?? 0,
    limit: limits[key] ?? null,
  }))
}
