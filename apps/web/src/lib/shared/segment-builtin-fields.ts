/**
 * Built-in user-segment field registry.
 *
 * Single source of truth for the set of built-in attributes that the
 * dynamic-segment evaluator understands. Consumed by both the server
 * evaluator and the rule-builder UI — keep this module free of DB
 * imports and server-only imports.
 */

export type FieldOperator =
  | 'eq'
  | 'neq'
  | 'lt'
  | 'lte'
  | 'gt'
  | 'gte'
  | 'contains'
  | 'starts_with'
  | 'ends_with'
  | 'is_set'
  | 'is_not_set'

/**
 * An operator with the catalog key that words its `label`. A module of data
 * cannot call a hook, so the English `label` names the message's default text
 * and the UI formats `labelId` in place.
 */
export interface FieldOperatorOption {
  value: FieldOperator
  label: string
  /** Catalog key for `label`; the English is its default message. */
  labelId?: string
}

export interface BuiltinField {
  /** The SegmentCondition.attribute value stored in the rules JSON */
  key: string
  /** Human label for the picker and attributes view */
  label: string
  /** Catalog key for `label`; the UI formats it in place. */
  labelId?: string
  /** Data type — drives operator choices and input control rendering */
  type: 'string' | 'number' | 'boolean' | 'date'
  /**
   * Logical grouping:
   * - 'attribute': a stored property on the user record (shown in User Attributes view)
   * - 'account': account-level facts (principal type, account age) — segment rules only
   * - 'activity': engagement counts — segment rules only
   * - 'company': standard fields on the person's company (via principal.company_id)
   */
  group: 'attribute' | 'account' | 'activity' | 'company'
  /** Short description shown as a tooltip or helper text */
  description?: string
  /** Catalog key for `description`. */
  descriptionId?: string
  /** Enum fields: list of accepted values rendered as a select input */
  allowedValues?: readonly string[]
  /**
   * Explicit operator list for this field, overriding the type-based default.
   * Must match exactly what buildConditionSql handles — the UI only shows
   * operators the evaluator will act on.
   */
  operators?: readonly FieldOperatorOption[]
}

/** Default operator sets by type — used when a field does not declare its own */
export const DEFAULT_OPERATORS: Record<
  'string' | 'number' | 'boolean' | 'date',
  readonly FieldOperatorOption[]
> = {
  string: [
    { value: 'eq', label: 'equals', labelId: 'admin.segments.operator.equals' },
    { value: 'neq', label: 'not equals', labelId: 'admin.segments.operator.notEquals' },
    { value: 'contains', label: 'contains', labelId: 'admin.segments.operator.contains' },
    { value: 'starts_with', label: 'starts with', labelId: 'admin.segments.operator.startsWith' },
    { value: 'ends_with', label: 'ends with', labelId: 'admin.segments.operator.endsWith' },
    { value: 'is_set', label: 'is set', labelId: 'admin.segments.operator.isSet' },
    { value: 'is_not_set', label: 'is not set', labelId: 'admin.segments.operator.isNotSet' },
  ],
  number: [
    { value: 'gt', label: 'greater than', labelId: 'admin.segments.operator.greaterThan' },
    { value: 'gte', label: 'at least', labelId: 'admin.segments.operator.atLeast' },
    { value: 'lt', label: 'less than', labelId: 'admin.segments.operator.lessThan' },
    { value: 'lte', label: 'at most', labelId: 'admin.segments.operator.atMost' },
    { value: 'eq', label: 'equals', labelId: 'admin.segments.operator.equals' },
    { value: 'neq', label: 'not equals', labelId: 'admin.segments.operator.notEquals' },
    { value: 'is_set', label: 'is set', labelId: 'admin.segments.operator.isSet' },
    { value: 'is_not_set', label: 'is not set', labelId: 'admin.segments.operator.isNotSet' },
  ],
  boolean: [
    { value: 'eq', label: 'is', labelId: 'admin.segments.operator.is' },
    { value: 'is_set', label: 'is set', labelId: 'admin.segments.operator.isSet' },
    { value: 'is_not_set', label: 'is not set', labelId: 'admin.segments.operator.isNotSet' },
  ],
  date: [
    { value: 'gt', label: 'before (days ago)', labelId: 'admin.segments.operator.beforeDaysAgo' },
    { value: 'lt', label: 'after (days ago)', labelId: 'admin.segments.operator.afterDaysAgo' },
    {
      value: 'gte',
      label: 'at least (days ago)',
      labelId: 'admin.segments.operator.atLeastDaysAgo',
    },
    {
      value: 'lte',
      label: 'at most (days ago)',
      labelId: 'admin.segments.operator.atMostDaysAgo',
    },
    { value: 'is_set', label: 'is set', labelId: 'admin.segments.operator.isSet' },
    { value: 'is_not_set', label: 'is not set', labelId: 'admin.segments.operator.isNotSet' },
  ],
}

/** Returns the operator list for a field, using its override or the type default */
export function getFieldOperators(field: BuiltinField): readonly FieldOperatorOption[] {
  return field.operators ?? DEFAULT_OPERATORS[field.type]
}

/**
 * All built-in fields, in display order.
 *
 * - `plan` and `metadata_key` are NOT included — those are the
 *   custom-attribute mechanism and have dedicated handling.
 *
 * `operators` overrides the type default for fields where the evaluator
 * supports a narrower or different set. Derived by reading buildConditionSql.
 */
export const BUILTIN_FIELDS = [
  {
    key: 'name',
    label: 'Name',
    labelId: 'admin.segments.field.name.label',
    type: 'string',
    group: 'attribute',
    description: "The user's display name from their profile.",
    descriptionId: 'admin.segments.field.name.description',
    // evaluator: eq/neq/contains/starts_with/ends_with/is_set/is_not_set — matches string default
  },
  {
    key: 'email',
    label: 'Email',
    labelId: 'admin.segments.field.email.label',
    type: 'string',
    group: 'attribute',
    description: "The user's email address.",
    descriptionId: 'admin.segments.field.email.description',
    // evaluator: full string default — eq/neq/contains/starts_with/ends_with/is_set/is_not_set
  },
  {
    key: 'email_verified',
    label: 'Email Verified',
    labelId: 'admin.segments.field.emailVerified.label',
    type: 'boolean',
    group: 'attribute',
    description: 'Whether the user has verified their email address.',
    descriptionId: 'admin.segments.field.emailVerified.description',
    // evaluator: eq only (plus is_set/is_not_set) — matches boolean default
  },
  {
    key: 'locale',
    label: 'Locale',
    labelId: 'admin.segments.field.locale.label',
    type: 'string',
    group: 'attribute',
    description:
      "BCP-47 locale from the user's identity provider (e.g. 'en', 'en-US'). Only set when SSO/OAuth supplies the claim.",
    descriptionId: 'admin.segments.field.locale.description',
    // evaluator: full string default — eq/neq/contains/starts_with/ends_with/is_set/is_not_set
  },
  {
    key: 'principal_type',
    label: 'Principal Type',
    labelId: 'admin.segments.field.principalType.label',
    type: 'string',
    group: 'account',
    description: 'Whether the principal is a human user or an anonymous visitor.',
    descriptionId: 'admin.segments.field.principalType.description',
    allowedValues: ['user', 'anonymous'] as const,
    // evaluator: only eq/neq via OPERATOR_SQL; is_set/is_not_set return TRUE/FALSE (trivially useless)
    operators: [
      { value: 'eq', label: 'equals', labelId: 'admin.segments.operator.equals' },
      { value: 'neq', label: 'not equals', labelId: 'admin.segments.operator.notEquals' },
    ],
  },
  {
    key: 'created_at_days_ago',
    label: 'Account Age (days)',
    labelId: 'admin.segments.field.accountAgeDays.label',
    type: 'number',
    group: 'account',
    description: 'How many days ago the principal was created.',
    descriptionId: 'admin.segments.field.accountAgeDays.description',
    // evaluator: all OPERATOR_SQL (gt/gte/lt/lte/eq/neq) — no is_set/is_not_set
    operators: [
      {
        value: 'gt',
        label: 'more than (days ago)',
        labelId: 'admin.segments.operator.moreThanDaysAgo',
      },
      {
        value: 'lt',
        label: 'less than (days ago)',
        labelId: 'admin.segments.operator.lessThanDaysAgo',
      },
      {
        value: 'gte',
        label: 'at least (days ago)',
        labelId: 'admin.segments.operator.atLeastDaysAgo',
      },
      {
        value: 'lte',
        label: 'at most (days ago)',
        labelId: 'admin.segments.operator.atMostDaysAgo',
      },
      { value: 'eq', label: 'equals', labelId: 'admin.segments.operator.equals' },
      { value: 'neq', label: 'not equals', labelId: 'admin.segments.operator.notEquals' },
    ],
  },
  {
    key: 'country',
    label: 'Country',
    labelId: 'admin.segments.field.country.label',
    type: 'string',
    group: 'account',
    description:
      "ISO-3166-1 alpha-2 country code captured from CDN-injected headers on sign-in (e.g. 'US', 'GB'). Only set when a geo-aware proxy is in front of the app.",
    descriptionId: 'admin.segments.field.country.description',
    // evaluator: full string default — eq/neq/contains/starts_with/ends_with/is_set/is_not_set
  },
  {
    key: 'last_active_days_ago',
    label: 'Last Active (days ago)',
    labelId: 'admin.segments.field.lastActiveDaysAgo.label',
    type: 'number',
    group: 'account',
    description:
      'How many days ago the user was last active (most recent session refresh, or sign-in if never refreshed).',
    descriptionId: 'admin.segments.field.lastActiveDaysAgo.description',
    // evaluator: OPERATOR_SQL + is_set (has ever signed in) / is_not_set (never signed in)
    operators: [
      {
        value: 'gt',
        label: 'more than (days ago)',
        labelId: 'admin.segments.operator.moreThanDaysAgo',
      },
      {
        value: 'lt',
        label: 'less than (days ago)',
        labelId: 'admin.segments.operator.lessThanDaysAgo',
      },
      {
        value: 'gte',
        label: 'at least (days ago)',
        labelId: 'admin.segments.operator.atLeastDaysAgo',
      },
      {
        value: 'lte',
        label: 'at most (days ago)',
        labelId: 'admin.segments.operator.atMostDaysAgo',
      },
      { value: 'eq', label: 'equals', labelId: 'admin.segments.operator.equals' },
      {
        value: 'is_set',
        label: 'has ever signed in',
        labelId: 'admin.segments.operator.hasEverSignedIn',
      },
      {
        value: 'is_not_set',
        label: 'has never signed in',
        labelId: 'admin.segments.operator.hasNeverSignedIn',
      },
    ],
  },
  {
    key: 'signup_source',
    label: 'Sign-up Source',
    labelId: 'admin.segments.field.signupSource.label',
    type: 'string',
    group: 'account',
    description:
      "How the person first signed up: an auth provider id (e.g. 'credential', 'google', 'github', 'sso') or 'email' for magic-link / OTP only.",
    descriptionId: 'admin.segments.field.signupSource.description',
    // evaluator: only eq/neq via OPERATOR_SQL; is_set/is_not_set are trivial because we COALESCE to 'email'
    operators: [
      { value: 'eq', label: 'equals', labelId: 'admin.segments.operator.equals' },
      { value: 'neq', label: 'not equals', labelId: 'admin.segments.operator.notEquals' },
    ],
  },
  {
    key: 'post_count',
    label: 'Post Count',
    labelId: 'admin.segments.field.postCount.label',
    type: 'number',
    group: 'activity',
    description: 'Number of feedback posts the user has submitted.',
    descriptionId: 'admin.segments.field.postCount.description',
    // evaluator: OPERATOR_SQL + is_set (> 0) / is_not_set (= 0)
    operators: [
      { value: 'gt', label: 'greater than', labelId: 'admin.segments.operator.greaterThan' },
      { value: 'gte', label: 'at least', labelId: 'admin.segments.operator.atLeast' },
      { value: 'lt', label: 'less than', labelId: 'admin.segments.operator.lessThan' },
      { value: 'lte', label: 'at most', labelId: 'admin.segments.operator.atMost' },
      { value: 'eq', label: 'equals', labelId: 'admin.segments.operator.equals' },
      { value: 'is_set', label: 'has any', labelId: 'admin.segments.operator.hasAny' },
      { value: 'is_not_set', label: 'has none', labelId: 'admin.segments.operator.hasNone' },
    ],
  },
  {
    key: 'vote_count',
    label: 'Vote Count',
    labelId: 'admin.segments.field.voteCount.label',
    type: 'number',
    group: 'activity',
    description: 'Number of votes the user has cast.',
    descriptionId: 'admin.segments.field.voteCount.description',
    operators: [
      { value: 'gt', label: 'greater than', labelId: 'admin.segments.operator.greaterThan' },
      { value: 'gte', label: 'at least', labelId: 'admin.segments.operator.atLeast' },
      { value: 'lt', label: 'less than', labelId: 'admin.segments.operator.lessThan' },
      { value: 'lte', label: 'at most', labelId: 'admin.segments.operator.atMost' },
      { value: 'eq', label: 'equals', labelId: 'admin.segments.operator.equals' },
      { value: 'is_set', label: 'has any', labelId: 'admin.segments.operator.hasAny' },
      { value: 'is_not_set', label: 'has none', labelId: 'admin.segments.operator.hasNone' },
    ],
  },
  {
    key: 'comment_count',
    label: 'Comment Count',
    labelId: 'admin.segments.field.commentCount.label',
    type: 'number',
    group: 'activity',
    description: 'Number of comments the user has made.',
    descriptionId: 'admin.segments.field.commentCount.description',
    operators: [
      { value: 'gt', label: 'greater than', labelId: 'admin.segments.operator.greaterThan' },
      { value: 'gte', label: 'at least', labelId: 'admin.segments.operator.atLeast' },
      { value: 'lt', label: 'less than', labelId: 'admin.segments.operator.lessThan' },
      { value: 'lte', label: 'at most', labelId: 'admin.segments.operator.atMost' },
      { value: 'eq', label: 'equals', labelId: 'admin.segments.operator.equals' },
      { value: 'is_set', label: 'has any', labelId: 'admin.segments.operator.hasAny' },
      { value: 'is_not_set', label: 'has none', labelId: 'admin.segments.operator.hasNone' },
    ],
  },
  {
    key: 'company_plan',
    label: 'Company plan',
    labelId: 'admin.segments.field.companyPlan.label',
    type: 'string',
    group: 'company',
    description: "The plan label on the person's company.",
    descriptionId: 'admin.segments.field.companyPlan.description',
    // evaluator: companyTextConditionSql — full string default (NULL-safe neq)
  },
  {
    key: 'company_mrr',
    label: 'Company monthly spend',
    labelId: 'admin.segments.field.companyMonthlySpend.label',
    type: 'number',
    group: 'company',
    description: "The company's monthly spend in whole currency units.",
    descriptionId: 'admin.segments.field.companyMonthlySpend.description',
    // evaluator: OPERATOR_SQL over (mrr_cents / 100.0) + presence — matches number default
  },
  {
    key: 'company_size',
    label: 'Company size',
    labelId: 'admin.segments.field.companySize.label',
    type: 'string',
    group: 'company',
    description: "The size field on the person's company (e.g. '11-50').",
    descriptionId: 'admin.segments.field.companySize.description',
    // evaluator: companyTextConditionSql — full string default (NULL-safe neq)
  },
  {
    key: 'company_industry',
    label: 'Company industry',
    labelId: 'admin.segments.field.companyIndustry.label',
    type: 'string',
    group: 'company',
    description: "The industry field on the person's company.",
    descriptionId: 'admin.segments.field.companyIndustry.description',
    // evaluator: companyTextConditionSql — full string default (NULL-safe neq)
  },
] satisfies readonly BuiltinField[]

/** Map from key to BuiltinField for O(1) lookup */
export const BUILTIN_FIELD_MAP: ReadonlyMap<string, BuiltinField> = new Map(
  BUILTIN_FIELDS.map((f) => [f.key, f])
)
