import type { ComponentProps, ReactNode } from 'react'
import { Squares2X2Icon } from '@heroicons/react/24/outline'
import type { IntlShape } from 'react-intl'
import { EmptyState } from '@/components/shared/empty-state'
import { NewButton } from '@/components/shared/new-button'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { cn } from '@/lib/shared/utils'
import { SettingsCard } from './settings-card'
import { RowActions, SettingsList, SettingsListRow } from './settings-list'

/** A built-in row's single action: the menu reads it through `labelId`/`hintId`. */
interface BuiltinAction {
  label: string
  labelId: string
  hint: string
  hintId: string
  destructive: boolean
  disabled: boolean
  onSelect: () => void
}

const BUILTIN_ACTIONS: BuiltinAction[] = [
  {
    label: 'Delete',
    labelId: 'common.delete',
    destructive: true,
    disabled: true,
    hint: 'Built-in attributes cannot be deleted',
    hintId: 'admin.settings.workspace.attributes.builtinDeleteHint',
    onSelect: () => {},
  },
]

const builtinActions = (intl: IntlShape): ComponentProps<typeof RowActions>['items'] =>
  BUILTIN_ACTIONS.map((action) => ({
    label: intl.formatMessage({ id: action.labelId, defaultMessage: action.label }),
    hint: intl.formatMessage({ id: action.hintId, defaultMessage: action.hint }),
    destructive: action.destructive,
    disabled: action.disabled,
    onSelect: action.onSelect,
  }))

/** One row of an attribute list: a built-in field or a custom attribute. */
export interface AttributeListItem {
  id: string
  label: string
  /** The machine key, shown in mono after the label. */
  attrKey: string
  /** The human type name ("Text", "Select"), shown muted after the key. */
  typeLabel: string
  description?: string | null
  /** Built-in fields are fixed: the menu offers only a disabled Delete with the reason. */
  builtin?: boolean
  /** Extra state badges (AI, Required to close, Archived). */
  badges?: ReactNode
  /** Dims the row (archived attributes). */
  muted?: boolean
  actions?: ComponentProps<typeof RowActions>['items']
}

interface AttributeListProps {
  items: AttributeListItem[]
  onNew: () => void
  /** One clause under "No attributes yet". */
  emptyDescription?: string
  /** Dialogs owned by the entity-specific list. */
  children?: ReactNode
}

/**
 * The attribute registry card shared by Users, Companies and Conversations:
 * header with the create action, one row per field, and the empty state. The
 * entity lists own their dialogs, built-in field sets and mutations.
 */
export function AttributeList({ items, onNew, emptyDescription, children }: AttributeListProps) {
  const intl = useOptionalIntl()
  return (
    <SettingsCard
      title={intl.formatMessage({
        id: 'admin.users.detail.attributes',
        defaultMessage: 'Attributes',
      })}
      flush
      action={<NewButton noun="attribute" onClick={onNew} />}
    >
      {items.length === 0 ? (
        <EmptyState
          size="compact"
          icon={Squares2X2Icon}
          title={intl.formatMessage({
            id: 'admin.settings.workspace.attributes.emptyTitle',
            defaultMessage: 'No attributes yet',
          })}
          description={emptyDescription}
          action={<NewButton noun="attribute" onClick={onNew} />}
        />
      ) : (
        <SettingsList>
          {items.map((item) => (
            <div key={item.id} className={cn(item.muted && 'opacity-60')}>
              <SettingsListRow
                title={item.label}
                badges={
                  <>
                    <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-normal text-muted-foreground">
                      {item.attrKey}
                    </code>
                    <span className="text-[13px] font-normal text-muted-foreground">
                      {item.typeLabel}
                    </span>
                    {item.badges}
                  </>
                }
                meta={item.description || undefined}
                actions={item.builtin ? builtinActions(intl) : item.actions}
              />
            </div>
          ))}
        </SettingsList>
      )}
      {children}
    </SettingsCard>
  )
}
