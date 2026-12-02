import { useQuery } from '@tanstack/react-query'
import { BookOpenIcon, ChartBarIcon, TrashIcon } from '@heroicons/react/16/solid'
import { PaneAddButton } from '@/components/shared/pane-add-button'
import { FilterSection } from '@/components/shared/filter-section'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { FilterList } from '@/components/admin/feedback/single-select-filter-list'
import { HelpCenterCategoryTree, type CategoryActions } from './help-center-category-tree'
import { helpCenterQueries } from '@/lib/client/queries/help-center'
import type { HelpCenterStatusFilter } from './use-help-center-filters'
import type { KbCategoryId } from '@quackback/ids'

interface HelpCenterFiltersProps {
  status: HelpCenterStatusFilter
  onStatusChange: (status: HelpCenterStatusFilter) => void
  selectedCategoryId: string | undefined
  onSelectCategory: (id: KbCategoryId | null) => void
  categoryActions: CategoryActions
  showDeleted?: boolean
  onShowDeletedChange?: (showDeleted: boolean | undefined) => void
  showPerformance?: boolean
  onShowPerformanceChange?: (showPerformance: boolean | undefined) => void
}

const ARTICLE_STATUSES: Array<{
  id: HelpCenterStatusFilter
  labelId: string
  label: string
  color?: string
}> = [
  { id: 'all', labelId: 'admin.changelog.status.all', label: 'All' },
  { id: 'draft', labelId: 'admin.changelog.status.draft', label: 'Draft', color: '#6b7280' },
  {
    id: 'published',
    labelId: 'admin.changelog.status.published',
    label: 'Published',
    color: '#22c55e',
  },
]

export function HelpCenterFiltersPanel({
  status,
  onStatusChange,
  selectedCategoryId,
  onSelectCategory,
  categoryActions,
  showDeleted,
  onShowDeletedChange,
  showPerformance,
  onShowPerformanceChange,
}: HelpCenterFiltersProps) {
  const intl = useOptionalIntl()
  const { data: categories = [] } = useQuery(helpCenterQueries.categories())
  const statuses = ARTICLE_STATUSES.map((item) => ({
    ...item,
    name: intl.formatMessage({ id: item.labelId, defaultMessage: item.label }),
  }))
  const otherOptions = [
    {
      id: 'performance',
      name: intl.formatMessage({
        id: 'admin.helpCenter.articlePerformance',
        defaultMessage: 'Article performance',
      }),
      icon: ChartBarIcon,
    },
    {
      id: 'deleted',
      name: intl.formatMessage({
        id: 'admin.helpCenter.deletedItems',
        defaultMessage: 'Deleted items',
      }),
      icon: TrashIcon,
    },
  ]

  return (
    <div className="space-y-0">
      <FilterSection
        title={intl.formatMessage({
          id: 'admin.changelog.filters.status',
          defaultMessage: 'Status',
        })}
      >
        <FilterList
          items={statuses}
          selectedIds={[status]}
          onSelect={(id) => onStatusChange(id as HelpCenterStatusFilter)}
          renderItem={(item) => (
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <span className="flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
                {item.color ? (
                  <span className="size-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                ) : (
                  <BookOpenIcon className="size-4" />
                )}
              </span>
              <span className="truncate">{item.name}</span>
            </span>
          )}
        />
      </FilterSection>

      <FilterSection
        title={intl.formatMessage({
          id: 'admin.helpCenter.categories',
          defaultMessage: 'Categories',
        })}
        action={
          <PaneAddButton
            label={intl.formatMessage({
              id: 'admin.helpCenter.newCategory',
              defaultMessage: 'New category',
            })}
            onClick={() => categoryActions.onNew(null)}
          />
        }
      >
        <HelpCenterCategoryTree
          categories={categories}
          selectedId={selectedCategoryId}
          onNavigate={onSelectCategory}
          actions={categoryActions}
        />
      </FilterSection>

      <FilterSection
        title={intl.formatMessage({ id: 'admin.helpCenter.other', defaultMessage: 'Other' })}
      >
        <FilterList
          items={otherOptions}
          selectedIds={[
            ...(showPerformance ? ['performance'] : []),
            ...(showDeleted ? ['deleted'] : []),
          ]}
          onSelect={(id) => {
            if (id === 'deleted') {
              onShowDeletedChange?.(!showDeleted || undefined)
            } else {
              onShowPerformanceChange?.(!showPerformance || undefined)
            }
          }}
        />
      </FilterSection>
    </div>
  )
}
