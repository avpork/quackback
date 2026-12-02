/**
 * The step palette: shown in the inspector when a "+" connector is active.
 * Search filters by label. Groups are Send, Collect, Logic, and Actions;
 * each icon uses the same tone as that step's card.
 */
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { useState, type ComponentType } from 'react'
import { ClockIcon, FunnelIcon, MagnifyingGlassIcon, ShareIcon } from '@heroicons/react/24/outline'
import { MENU_LABEL, MENU_ROW } from '@/components/ui/menu'
import { ACTION_ICONS, BLOCK_ICONS, STEP_TILE } from '../step-visuals'
import { ACTION_TONE, type Tone } from '../step-content'
import {
  ACTION_LABEL_IDS,
  ACTION_LABELS,
  ACTION_TYPES,
  BLOCK_STEP_LABEL_IDS,
  BLOCK_STEP_LABELS,
  COLLECT_BLOCK_KINDS,
  PARKING_BLOCK_KINDS,
  SEND_BLOCK_KINDS,
  type ActionType,
  type BlockStepKind,
  type TreeStep,
  type WorkflowClassValue,
} from '../../workflow-graph'

interface PaletteItem {
  label: string
  labelId?: string
  icon: ComponentType<{ className?: string }>
  tone: Tone
  onSelect: () => void
  disabled?: boolean
  reason?: string
}

export function StepPalette({
  onInsert,
  workflowClass = 'customer_facing',
}: {
  onInsert: (kind: TreeStep['kind'], actionType?: ActionType) => void
  workflowClass?: WorkflowClassValue
}) {
  const intl = useOptionalIntl()
  const [query, setQuery] = useState('')

  const blockItem = (kind: BlockStepKind): PaletteItem => {
    const parkingBlocked = workflowClass !== 'customer_facing' && PARKING_BLOCK_KINDS.has(kind)
    return {
      label: BLOCK_STEP_LABELS[kind],
      labelId: BLOCK_STEP_LABEL_IDS[kind],
      icon: BLOCK_ICONS[kind],
      tone: 'pink',
      onSelect: () => {
        if (!parkingBlocked) onInsert(kind)
      },
      disabled: parkingBlocked,
      reason: parkingBlocked
        ? "Customer-facing workflows only: a background run can't wait for the reply"
        : undefined,
    }
  }
  const send: PaletteItem[] = SEND_BLOCK_KINDS.map(blockItem)
  const collect: PaletteItem[] = COLLECT_BLOCK_KINDS.map(blockItem)
  const logic: PaletteItem[] = [
    {
      label: 'Condition',
      labelId: 'admin.automation.inspector.condition',
      icon: FunnelIcon,
      tone: 'violet',
      onSelect: () => onInsert('condition'),
    },
    {
      label: 'Branch into paths',
      labelId: 'admin.automation.inspector.branchIntoPaths',
      icon: ShareIcon,
      tone: 'violet',
      onSelect: () => onInsert('branch'),
    },
    {
      label: 'Wait',
      labelId: 'admin.automation.inspector.wait',
      icon: ClockIcon,
      tone: 'amber',
      onSelect: () => onInsert('wait'),
    },
  ]
  const actions: PaletteItem[] = ACTION_TYPES.map((type) => ({
    label: ACTION_LABELS[type],
    labelId: ACTION_LABEL_IDS[type],
    icon: ACTION_ICONS[type],
    tone: ACTION_TONE[type],
    onSelect: () => onInsert('action', type),
  }))

  const q = query.trim().toLowerCase()
  const matches = (item: PaletteItem) => !q || item.label.toLowerCase().includes(q)
  const groups = [
    { label: 'Send', labelId: 'automation.test.send', items: send.filter(matches) },
    {
      label: 'Collect',
      labelId: 'admin.automation.inspector.collect',
      items: collect.filter(matches),
    },
    { label: 'Logic', labelId: 'admin.automation.inspector.logic', items: logic.filter(matches) },
    { label: 'Actions', labelId: 'automation.agent.tabs.actions', items: actions.filter(matches) },
  ].filter((g) => g.items.length > 0)

  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="relative">
        <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={intl.formatMessage({
            id: 'admin.automation.inspector.searchSteps',
            defaultMessage: 'Search steps…',
          })}
          aria-label={intl.formatMessage({
            id: 'admin.automation.inspector.searchSteps2',
            defaultMessage: 'Search steps',
          })}
          className="w-full rounded-md border border-input bg-secondary py-1.5 pr-2.5 pl-8 text-xs outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>
      {groups.length === 0 ? (
        <p className="px-1 text-xs text-muted-foreground">
          {intl.formatMessage({
            id: 'admin.automation.inspector.noStepsMatch',
            defaultMessage: 'No steps match "',
          })}
          {query}".
        </p>
      ) : (
        groups.map((group) => (
          <PaletteGroup
            key={group.label}
            label={
              group.labelId
                ? intl.formatMessage({ id: group.labelId, defaultMessage: group.label })
                : group.label
            }
            items={group.items}
          />
        ))
      )}
    </div>
  )
}

function PaletteGroup({ label, items }: { label: string; items: PaletteItem[] }) {
  const intl = useOptionalIntl()
  return (
    <div>
      <div className={`mb-1 px-1 ${MENU_LABEL}`}>{label}</div>
      <div className="space-y-0.5">
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={item.onSelect}
            disabled={item.disabled}
            title={item.reason}
            className={`${MENU_ROW} w-full text-left hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-50`}
          >
            <span
              className={`flex size-6 shrink-0 items-center justify-center rounded-md ${STEP_TILE}`}
            >
              <item.icon className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1">
              {item.labelId
                ? intl.formatMessage({ id: item.labelId, defaultMessage: item.label })
                : item.label}
              {item.reason && (
                <span className="mt-0.5 block text-[11px] text-muted-foreground">
                  {item.reason}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
