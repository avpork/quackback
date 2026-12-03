'use client'

import React, { useState, useEffect } from 'react'
import { PlusIcon, XMarkIcon } from '@heroicons/react/24/solid'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/shared/utils'
import type { SegmentId } from '@quackback/ids'
import {
  BUILTIN_FIELDS,
  BUILTIN_FIELD_MAP,
  DEFAULT_OPERATORS,
} from '@/lib/shared/segment-builtin-fields'
import type { FieldOperator } from '@/lib/shared/segment-builtin-fields'
import { SearchableInput } from '@/components/ui/searchable-input'
import { fetchSegmentAttributeValuesFn } from '@/lib/server/functions/admin'
import { CUSTOM_ATTR_PREFIX, COMPANY_ATTR_PREFIX } from './segment-utils'

// Attributes with DB-backed value typeahead. Matches SEARCHABLE_ATTRIBUTES
// in segment-attribute-values.ts; kept duplicated here to avoid pulling
// a server-only module into the client bundle.
const SEARCHABLE_VALUE_ATTRIBUTES = new Set(['country', 'locale', 'name', 'email', 'signup_source'])

type RuleOperator = FieldOperator

export interface RuleCondition {
  attribute: string
  operator: RuleOperator
  value: string
  metadataKey?: string
}

export interface CustomAttrDef {
  id: string
  key: string
  label: string
  type: 'string' | 'number' | 'boolean' | 'date' | 'currency'
  currencyCode?: string | null
  description?: string | null
}

/**
 * An operator with the catalog key that words it. The shared vocabularies in
 * `segment-builtin-fields.ts` carry English `label`s, so the id is looked up by
 * operator value and the English is kept as the default message.
 */
type OperatorOption = { value: RuleOperator; labelId: string; label: string }

/**
 * Every operator this form offers, each with its key and its English side by
 * side. Lists are built by name (`operators('eq', 'neq')`), so an operator is
 * worded once wherever it appears.
 */
const OPERATOR_OPTION: Record<string, OperatorOption> = {
  eq: { value: 'eq', labelId: 'admin.segments.operator.equals', label: 'equals' },
  neq: { value: 'neq', labelId: 'admin.segments.operator.notEquals', label: 'not equals' },
  contains: {
    value: 'contains',
    labelId: 'admin.segments.operator.contains',
    label: 'contains',
  },
  starts_with: {
    value: 'starts_with',
    labelId: 'admin.segments.operator.startsWith',
    label: 'starts with',
  },
  ends_with: {
    value: 'ends_with',
    labelId: 'admin.segments.operator.endsWith',
    label: 'ends with',
  },
  is_set: { value: 'is_set', labelId: 'admin.segments.operator.isSet', label: 'is set' },
  is_not_set: {
    value: 'is_not_set',
    labelId: 'admin.segments.operator.isNotSet',
    label: 'is not set',
  },
  gt: { value: 'gt', labelId: 'admin.segments.operator.greaterThan', label: 'greater than' },
  gte: { value: 'gte', labelId: 'admin.segments.operator.atLeast', label: 'at least' },
  lt: { value: 'lt', labelId: 'admin.segments.operator.lessThan', label: 'less than' },
  lte: { value: 'lte', labelId: 'admin.segments.operator.atMost', label: 'at most' },
}

const operators = (...values: RuleOperator[]): OperatorOption[] =>
  values.map((value) => OPERATOR_OPTION[value]!)

/** Pairs each shared English label with its key, by operator value. */
const withLabelIds = (list: readonly { value: RuleOperator; label: string }[]): OperatorOption[] =>
  operators(...list.map((op) => op.value))

/** Operators for custom attributes and the metadata_key escape hatch */
const CUSTOM_ATTR_OPERATORS: Record<
  'string' | 'number' | 'boolean' | 'date' | 'currency',
  OperatorOption[]
> = {
  string: withLabelIds(DEFAULT_OPERATORS.string),
  number: withLabelIds(DEFAULT_OPERATORS.number),
  boolean: withLabelIds(DEFAULT_OPERATORS.boolean),
  date: withLabelIds(DEFAULT_OPERATORS.date),
  currency: operators('gt', 'gte', 'lt', 'lte', 'eq', 'neq', 'is_set', 'is_not_set'),
}

/** Operators for the metadata_key (Custom metadata key) escape hatch */
const METADATA_KEY_OPERATORS: OperatorOption[] = operators(
  'eq',
  'neq',
  'contains',
  'is_set',
  'is_not_set'
)

function getCustomAttrKey(attribute: string): string | null {
  return attribute.startsWith(CUSTOM_ATTR_PREFIX)
    ? attribute.slice(CUSTOM_ATTR_PREFIX.length)
    : null
}

function getCompanyAttrKey(attribute: string): string | null {
  return attribute.startsWith(COMPANY_ATTR_PREFIX)
    ? attribute.slice(COMPANY_ATTR_PREFIX.length)
    : null
}

/** Resolve operator list for any attribute string (built-in, custom, or metadata_key) */
function getOperatorsForAttribute(
  attribute: string,
  customAttributes?: CustomAttrDef[],
  companyAttributes?: CustomAttrDef[]
): OperatorOption[] {
  if (attribute === 'metadata_key') return METADATA_KEY_OPERATORS
  const companyKey = getCompanyAttrKey(attribute)
  if (companyKey !== null) {
    const def = companyAttributes?.find((a) => a.key === companyKey)
    return def ? CUSTOM_ATTR_OPERATORS[def.type] : CUSTOM_ATTR_OPERATORS.string
  }
  const customKey = getCustomAttrKey(attribute)
  if (customKey !== null) {
    const def = customAttributes?.find((a) => a.key === customKey)
    return def ? CUSTOM_ATTR_OPERATORS[def.type] : CUSTOM_ATTR_OPERATORS.string
  }
  const field = BUILTIN_FIELD_MAP.get(attribute)
  if (field) return withLabelIds(field.operators ?? DEFAULT_OPERATORS[field.type])
  // Unknown attribute from a saved rule: fall back to a minimal set so it
  // renders without crashing rather than offering operators that may not apply.
  return operators('eq', 'neq', 'is_set', 'is_not_set')
}

function RuleConditionRow({
  condition,
  onChange,
  onRemove,
  customAttributes,
  companyAttributes,
}: {
  condition: RuleCondition
  onChange: (updated: RuleCondition) => void
  onRemove: () => void
  customAttributes?: CustomAttrDef[]
  companyAttributes?: CustomAttrDef[]
}) {
  const intl = useOptionalIntl()
  const customAttrKey = getCustomAttrKey(condition.attribute)
  const companyAttrKey = getCompanyAttrKey(condition.attribute)
  const customAttrDef = customAttrKey
    ? (customAttributes?.find((a) => a.key === customAttrKey) ?? null)
    : companyAttrKey
      ? (companyAttributes?.find((a) => a.key === companyAttrKey) ?? null)
      : null
  const builtinField = BUILTIN_FIELD_MAP.get(condition.attribute)

  const operators = getOperatorsForAttribute(
    condition.attribute,
    customAttributes,
    companyAttributes
  )

  // Value input type classification
  const isNumericBuiltIn = builtinField?.type === 'number'
  const isCustomNumeric = customAttrDef?.type === 'number' || customAttrDef?.type === 'currency'
  const isCustomDate = customAttrDef?.type === 'date'
  const isNumeric = isNumericBuiltIn || isCustomNumeric || isCustomDate

  const isBooleanBuiltIn = builtinField?.type === 'boolean'
  const isCustomBoolean = customAttrDef?.type === 'boolean'
  const isBoolean = isBooleanBuiltIn || isCustomBoolean

  // Enum fields with a fixed set of allowed values (e.g. principal_type)
  const allowedValues = builtinField?.allowedValues
  // DB-backed value typeahead — skipped for substring operators (the
  // user is searching for a fragment, not picking an exact value) and
  // for the enum-style allowedValues path which uses a strict Select.
  const isSubstringOp =
    condition.operator === 'contains' ||
    condition.operator === 'starts_with' ||
    condition.operator === 'ends_with'
  const useSearchableInput =
    !isSubstringOp && !allowedValues && SEARCHABLE_VALUE_ATTRIBUTES.has(condition.attribute)

  const isPresenceOp = condition.operator === 'is_set' || condition.operator === 'is_not_set'

  const getFirstOperator = (attr: string): RuleOperator => {
    return (getOperatorsForAttribute(attr, customAttributes, companyAttributes)[0]?.value ??
      'eq') as RuleOperator
  }

  return (
    <div className="flex items-start gap-2">
      {/* Attribute */}
      <Select
        value={condition.attribute}
        onValueChange={(val) =>
          onChange({
            ...condition,
            attribute: val,
            operator: getFirstOperator(val),
            value: '',
            metadataKey: getCustomAttrKey(val) ?? getCompanyAttrKey(val) ?? undefined,
          })
        }
      >
        <SelectTrigger size="sm" className="w-[160px] shrink-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(
            [
              {
                group: 'attribute',
                labelId: 'admin.segments.group.builtIn',
                label: 'Built-in fields',
              },
              { group: 'account', labelId: 'admin.segments.group.account', label: 'Account' },
              { group: 'activity', labelId: 'admin.segments.group.activity', label: 'Activity' },
              { group: 'company', labelId: 'admin.segments.group.company', label: 'Company' },
            ] as const
          ).map(({ group, labelId, label }, i) => {
            const fields = BUILTIN_FIELDS.filter((f) => f.group === group)
            return (
              <React.Fragment key={group}>
                {i > 0 && <SelectSeparator />}
                <SelectGroup>
                  <SelectLabel className="px-2 py-1.5">
                    {intl.formatMessage({ id: labelId, defaultMessage: label })}
                  </SelectLabel>
                  {fields.map((field) => (
                    <SelectItem key={field.key} value={field.key}>
                      {field.labelId
                        ? intl.formatMessage({ id: field.labelId, defaultMessage: field.label })
                        : field.label}
                    </SelectItem>
                  ))}
                  {group === 'attribute' && (
                    <SelectItem value="metadata_key">
                      {intl.formatMessage({
                        id: 'admin.segments.customMetadataKey',
                        defaultMessage: 'Custom metadata key',
                      })}
                    </SelectItem>
                  )}
                </SelectGroup>
              </React.Fragment>
            )
          })}
          {customAttributes && customAttributes.length > 0 && (
            <>
              <SelectSeparator />
              <SelectGroup>
                <SelectLabel className="px-2 py-1.5">
                  {intl.formatMessage({
                    id: 'admin.segments.customAttributes',
                    defaultMessage: 'Custom attributes',
                  })}
                </SelectLabel>
                {customAttributes.map((attr) => (
                  <SelectItem
                    key={`${CUSTOM_ATTR_PREFIX}${attr.key}`}
                    value={`${CUSTOM_ATTR_PREFIX}${attr.key}`}
                  >
                    {attr.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </>
          )}
          {companyAttributes && companyAttributes.length > 0 && (
            <>
              <SelectSeparator />
              <SelectGroup>
                <SelectLabel className="px-2 py-1.5">
                  {intl.formatMessage({
                    id: 'admin.segments.companyAttributes',
                    defaultMessage: 'Company attributes',
                  })}
                </SelectLabel>
                {companyAttributes.map((attr) => (
                  <SelectItem
                    key={`${COMPANY_ATTR_PREFIX}${attr.key}`}
                    value={`${COMPANY_ATTR_PREFIX}${attr.key}`}
                  >
                    {attr.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </>
          )}
        </SelectContent>
      </Select>

      {/* Operator */}
      <Select
        value={condition.operator}
        onValueChange={(val) => onChange({ ...condition, operator: val as RuleOperator })}
      >
        <SelectTrigger size="sm" className="w-[130px] shrink-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {operators.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {intl.formatMessage({ id: opt.labelId, defaultMessage: opt.label })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {condition.attribute === 'metadata_key' && (
        <Input
          className="h-8 text-xs w-[100px] shrink-0"
          placeholder={intl.formatMessage({
            id: 'admin.segments.metadataKeyPlaceholder',
            defaultMessage: 'key',
          })}
          value={condition.metadataKey ?? ''}
          onChange={(e) => onChange({ ...condition, metadataKey: e.target.value })}
        />
      )}

      {!isPresenceOp && allowedValues && allowedValues.length > 0 && (
        <Select
          value={condition.value || String(allowedValues[0])}
          onValueChange={(val) => onChange({ ...condition, value: val })}
        >
          <SelectTrigger size="sm" className="flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {allowedValues.map((v) => (
              <SelectItem key={v} value={v}>
                {v}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {!isPresenceOp && !allowedValues && isBoolean && (
        <Select
          value={condition.value || 'true'}
          onValueChange={(val) => onChange({ ...condition, value: val })}
        >
          <SelectTrigger size="sm" className="flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="true">
              {intl.formatMessage({ id: 'admin.segments.true', defaultMessage: 'True' })}
            </SelectItem>
            <SelectItem value="false">
              {intl.formatMessage({ id: 'admin.segments.false', defaultMessage: 'False' })}
            </SelectItem>
          </SelectContent>
        </Select>
      )}
      {!isPresenceOp && !allowedValues && !isBoolean && useSearchableInput && (
        <SearchableInput
          className="flex-1"
          value={condition.value}
          onChange={(v) => onChange({ ...condition, value: v })}
          placeholder={intl.formatMessage({
            id: 'admin.segments.typeToSearch',
            defaultMessage: 'Type to search',
          })}
          fetchOptions={async (query) => {
            const res = await fetchSegmentAttributeValuesFn({
              data: {
                attribute: condition.attribute as
                  'country' | 'locale' | 'name' | 'email' | 'signup_source',
                query,
                limit: 20,
              },
            })
            return res.values.map((v) => ({
              value: v.value,
              meta: intl.formatMessage(
                {
                  id: 'admin.segments.peopleCount',
                  defaultMessage: '{count, plural, one {# person} other {# people}}',
                },
                { count: v.count }
              ),
            }))
          }}
        />
      )}
      {!isPresenceOp && !allowedValues && !isBoolean && !useSearchableInput && (
        <Input
          className="h-8 text-xs flex-1"
          type={isNumeric ? 'number' : 'text'}
          placeholder={
            isNumeric
              ? '0'
              : intl.formatMessage({ id: 'admin.segments.value', defaultMessage: 'value' })
          }
          value={condition.value}
          onChange={(e) => onChange({ ...condition, value: e.target.value })}
        />
      )}
      {isPresenceOp && <div className="flex-1" />}

      {/* Remove */}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-8 w-8 p-0 shrink-0 text-muted-foreground hover:text-destructive"
        onClick={onRemove}
      >
        <XMarkIcon className="h-3.5 w-3.5" />
      </Button>
    </div>
  )
}

function RuleBuilder({
  match,
  conditions,
  onMatchChange,
  onConditionsChange,
  customAttributes,
  companyAttributes,
}: {
  match: 'all' | 'any'
  conditions: RuleCondition[]
  onMatchChange: (v: 'all' | 'any') => void
  onConditionsChange: (v: RuleCondition[]) => void
  customAttributes?: CustomAttrDef[]
  companyAttributes?: CustomAttrDef[]
}) {
  const intl = useOptionalIntl()
  const handleAdd = () => {
    const firstField = BUILTIN_FIELDS[0]
    const firstOp = (DEFAULT_OPERATORS[firstField.type][0]?.value ?? 'eq') as RuleOperator
    onConditionsChange([...conditions, { attribute: firstField.key, operator: firstOp, value: '' }])
  }

  const handleChange = (idx: number, updated: RuleCondition) => {
    const next = [...conditions]
    next[idx] = updated
    onConditionsChange(next)
  }

  const handleRemove = (idx: number) => {
    onConditionsChange(conditions.filter((_, i) => i !== idx))
  }

  return (
    <div className="space-y-3">
      {/* Match type */}
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>
          {intl.formatMessage({
            id: 'admin.segments.usersMustMatch',
            defaultMessage: 'Users must match',
          })}
        </span>
        <Select value={match} onValueChange={(v) => onMatchChange(v as 'all' | 'any')}>
          <SelectTrigger size="sm" className="w-20">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">
              {intl.formatMessage({ id: 'admin.segments.matchAll', defaultMessage: 'ALL' })}
            </SelectItem>
            <SelectItem value="any">
              {intl.formatMessage({ id: 'admin.segments.matchAny', defaultMessage: 'ANY' })}
            </SelectItem>
          </SelectContent>
        </Select>
        <span>
          {intl.formatMessage({
            id: 'admin.segments.ofTheseConditions',
            defaultMessage: 'of these conditions:',
          })}
        </span>
      </div>

      {/* Conditions */}
      <div className="space-y-2">
        {conditions.map((cond, idx) => (
          <RuleConditionRow
            key={idx}
            condition={cond}
            onChange={(updated) => handleChange(idx, updated)}
            onRemove={() => handleRemove(idx)}
            customAttributes={customAttributes}
            companyAttributes={companyAttributes}
          />
        ))}
      </div>

      <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={handleAdd}>
        <PlusIcon className="h-3.5 w-3.5 mr-1" />
        {intl.formatMessage({
          id: 'admin.segments.addCondition',
          defaultMessage: 'Add condition',
        })}
      </Button>
    </div>
  )
}

export interface SegmentFormValues {
  name: string
  description: string
  type: 'manual' | 'dynamic'
  rules: {
    match: 'all' | 'any'
    conditions: RuleCondition[]
  }
}

interface SegmentFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialValues?: Partial<SegmentFormValues> & { id?: SegmentId }
  onSubmit: (values: SegmentFormValues) => Promise<void>
  isPending?: boolean
  customAttributes?: CustomAttrDef[]
  companyAttributes?: CustomAttrDef[]
}

export function SegmentFormDialog({
  open,
  onOpenChange,
  initialValues,
  onSubmit,
  isPending,
  customAttributes,
  companyAttributes,
}: SegmentFormDialogProps) {
  const intl = useOptionalIntl()
  const isEditing = !!initialValues?.id

  const [name, setName] = useState(initialValues?.name ?? '')
  const [description, setDescription] = useState(initialValues?.description ?? '')
  const [type, setType] = useState<'manual' | 'dynamic'>(initialValues?.type ?? 'manual')
  const [ruleMatch, setRuleMatch] = useState<'all' | 'any'>(initialValues?.rules?.match ?? 'all')
  const [conditions, setConditions] = useState<RuleCondition[]>(
    (initialValues?.rules?.conditions as RuleCondition[]) ?? []
  )

  // Reset when dialog opens with new initial values
  useEffect(() => {
    if (open) {
      setName(initialValues?.name ?? '')
      setDescription(initialValues?.description ?? '')
      setType(initialValues?.type ?? 'manual')
      setRuleMatch(initialValues?.rules?.match ?? 'all')
      setConditions((initialValues?.rules?.conditions as RuleCondition[]) ?? [])
    }
  }, [open])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    await onSubmit({
      name: name.trim(),
      description: description.trim(),
      type,
      rules: {
        match: ruleMatch,
        conditions,
      },
    })
  }

  const canSubmit = name.trim().length > 0 && (type === 'manual' || conditions.length > 0)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {isEditing
              ? intl.formatMessage({
                  id: 'admin.segments.editSegment',
                  defaultMessage: 'Edit segment',
                })
              : intl.formatMessage({
                  id: 'admin.segments.createSegment',
                  defaultMessage: 'Create segment',
                })}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Type selector - only when creating */}
          {!isEditing && (
            <div className="flex gap-3">
              {(['manual', 'dynamic'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={cn(
                    'flex-1 px-4 py-3 rounded-lg border-2 text-left transition-colors',
                    type === t
                      ? 'border-primary bg-primary/5'
                      : 'border-border hover:border-border/80'
                  )}
                >
                  <div className="font-medium text-sm capitalize">{t}</div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {t === 'manual'
                      ? intl.formatMessage({
                          id: 'admin.segments.manualHint',
                          defaultMessage: 'Manually assign users to this segment',
                        })
                      : intl.formatMessage({
                          id: 'admin.segments.dynamicHint',
                          defaultMessage: 'Auto-populate based on rules',
                        })}
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Name */}
          <div className="space-y-1.5">
            <Label htmlFor="seg-name">
              {intl.formatMessage({ id: 'admin.segments.name', defaultMessage: 'Name' })}
            </Label>
            <Input
              id="seg-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={intl.formatMessage({
                id: 'admin.segments.namePlaceholder',
                defaultMessage: 'Enterprise customers',
              })}
              required
            />
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <Label htmlFor="seg-desc">
              {intl.formatMessage({
                id: 'admin.segments.description',
                defaultMessage: 'Description',
              })}
              <span className="text-muted-foreground font-normal">
                {intl.formatMessage({ id: 'common.optional', defaultMessage: '(optional)' })}
              </span>
            </Label>
            <Input
              id="seg-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={intl.formatMessage({
                id: 'admin.segments.descriptionPlaceholder',
                defaultMessage: 'High-activity users with 10+ posts',
              })}
            />
          </div>

          {/* Rules (dynamic only) */}
          {type === 'dynamic' && (
            <div className="space-y-2 border border-border/50 rounded-lg p-4 bg-muted/20">
              <Label className="text-sm font-medium">
                {intl.formatMessage({ id: 'admin.segments.rules', defaultMessage: 'Rules' })}
              </Label>
              <p className="text-xs text-muted-foreground">
                {intl.formatMessage({
                  id: 'admin.segments.rulesHint',
                  defaultMessage:
                    'Define conditions to automatically match users. Membership is refreshed when you trigger evaluation.',
                })}
              </p>
              <p className="text-xs text-muted-foreground">
                {intl.formatMessage({
                  id: 'admin.segments.audienceHint',
                  defaultMessage:
                    "Heads up: segments only include users in your audience. Your team and admins won't show up here, even if they match the rules.",
                })}
              </p>
              <RuleBuilder
                match={ruleMatch}
                conditions={conditions}
                onMatchChange={setRuleMatch}
                onConditionsChange={setConditions}
                customAttributes={customAttributes}
                companyAttributes={companyAttributes}
              />
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isPending}
            >
              {intl.formatMessage({ id: 'common.cancel', defaultMessage: 'Cancel' })}
            </Button>
            <Button type="submit" disabled={!canSubmit || isPending}>
              {isPending
                ? intl.formatMessage({ id: 'admin.segments.saving', defaultMessage: 'Saving…' })
                : isEditing
                  ? intl.formatMessage({
                      id: 'admin.segments.saveChanges',
                      defaultMessage: 'Save changes',
                    })
                  : intl.formatMessage({
                      id: 'admin.segments.createSegment',
                      defaultMessage: 'Create segment',
                    })}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
