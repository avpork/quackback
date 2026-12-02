import { useState } from 'react'
import { FolderIcon, TagIcon, TrashIcon } from '@heroicons/react/24/outline'
import { cn } from '@/lib/shared/utils'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { FilterAddButton, FilterChip } from '@/components/shared/filter-chip'
import type { HelpCenterStatusFilter } from './use-help-center-filters'

interface Category {
  id: string
  name: string
}

interface HelpCenterActiveFiltersBarProps {
  status: HelpCenterStatusFilter
  category?: string
  /** Pre-built display label (e.g. "Parent › Child") — overrides the ID lookup. */
  categoryLabel?: string
  categories: ReadonlyArray<Category>
  showDeleted?: boolean
  onClearStatus: () => void
  onClearCategory: () => void
  onClearShowDeleted: () => void
  onClearAll: () => void
  onSetStatus: (status: 'draft' | 'published') => void
  onSetCategory: (categoryId: string) => void
}

const STATUS_OPTIONS: { id: 'draft' | 'published'; labelId: string; label: string }[] = [
  { id: 'draft', labelId: 'admin.changelog.status.draft', label: 'Draft' },
  { id: 'published', labelId: 'admin.changelog.status.published', label: 'Published' },
]

const MENU_ITEM_CLASS = cn(
  'w-full flex items-center gap-2 px-2.5 py-1.5 text-[13px]',
  'text-foreground/80 hover:bg-muted/50 transition-colors'
)

export function HelpCenterActiveFiltersBar({
  status,
  category,
  categoryLabel,
  categories,
  showDeleted,
  onClearStatus,
  onClearCategory,
  onClearShowDeleted,
  onClearAll,
  onSetStatus,
  onSetCategory,
}: HelpCenterActiveFiltersBarProps) {
  const intl = useOptionalIntl()
  const categoryName = category
    ? (categoryLabel ??
      categories.find((c) => c.id === category)?.name ??
      intl.formatMessage({ id: 'admin.helpCenter.category', defaultMessage: 'Category' }))
    : null

  const hasStatusFilter = status !== 'all'
  const hasCategoryFilter = !!categoryName

  const activeCount =
    (hasStatusFilter ? 1 : 0) + (hasCategoryFilter ? 1 : 0) + (showDeleted ? 1 : 0)

  if (activeCount === 0) return null

  const statusOptions = STATUS_OPTIONS.map((o) => ({
    id: o.id,
    label: intl.formatMessage({ id: o.labelId, defaultMessage: o.label }),
  }))

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {hasStatusFilter && (
        <FilterChip
          icon={TagIcon}
          label={intl.formatMessage({ id: 'admin.changelog.filters.status', defaultMessage: 'Status' })}
          value={intl.formatMessage({
            id: status === 'draft' ? 'admin.changelog.status.draft' : 'admin.changelog.status.published',
            defaultMessage: status === 'draft' ? 'Draft' : 'Published',
          })}
          valueId={status}
          onRemove={onClearStatus}
          onChange={(id) => onSetStatus(id as 'draft' | 'published')}
          options={statusOptions}
        />
      )}

      {hasCategoryFilter && (
        <FilterChip
          icon={FolderIcon}
          label={intl.formatMessage({ id: 'admin.helpCenter.category', defaultMessage: 'Category' })}
          value={categoryName!}
          valueId={category!}
          onRemove={onClearCategory}
          onChange={onSetCategory}
          options={categories.map((c) => ({ id: c.id, label: c.name }))}
        />
      )}

      {showDeleted && (
        <FilterChip
          icon={TrashIcon}
          label={intl.formatMessage({ id: 'admin.helpCenter.showing', defaultMessage: 'Showing' })}
          value={intl.formatMessage({
            id: 'admin.helpCenter.deletedLabel',
            defaultMessage: 'Deleted',
          })}
          valueId="deleted"
          onRemove={onClearShowDeleted}
        />
      )}

      {activeCount > 1 && (
        <button
          type="button"
          onClick={onClearAll}
          className="ml-1 text-[13px] text-muted-foreground hover:text-foreground underline underline-offset-2"
        >
          {intl.formatMessage({ id: 'admin.helpCenter.clearAll', defaultMessage: 'Clear all' })}
        </button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Filter popover
// ---------------------------------------------------------------------------

interface HelpCenterFilterButtonProps {
  canAddStatus: boolean
  canAddCategory: boolean
  categories: ReadonlyArray<Category>
  onSetStatus: (status: 'draft' | 'published') => void
  onSetCategory: (categoryId: string) => void
}

/** The Filter control that opens the status and category menu; lives in the list toolbar. */
export function HelpCenterFilterButton({
  canAddStatus,
  canAddCategory,
  categories,
  onSetStatus,
  onSetCategory,
}: HelpCenterFilterButtonProps) {
  const intl = useOptionalIntl()
  const [open, setOpen] = useState(false)
  const [activeMenu, setActiveMenu] = useState<null | 'status' | 'category'>(null)

  const handleOpenChange = (o: boolean) => {
    setOpen(o)
    if (!o) setActiveMenu(null)
  }

  const statusOptions = STATUS_OPTIONS.map((o) => ({
    id: o.id,
    label: intl.formatMessage({ id: o.labelId, defaultMessage: o.label }),
  }))

  // With both filters set there is nothing left to add.
  if (!canAddStatus && !canAddCategory) return null

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <FilterAddButton />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-44 p-0">
        <div className="py-1">
          {activeMenu === null && (
            <>
              {canAddStatus && (
                <button
                  type="button"
                  className={MENU_ITEM_CLASS}
                  onClick={() => setActiveMenu('status')}
                >
                  <TagIcon className="size-4 text-muted-foreground" />
                  {intl.formatMessage({
                    id: 'admin.changelog.filters.status',
                    defaultMessage: 'Status',
                  })}
                </button>
              )}
              {canAddCategory && (
                <button
                  type="button"
                  className={MENU_ITEM_CLASS}
                  onClick={() => setActiveMenu('category')}
                >
                  <FolderIcon className="size-4 text-muted-foreground" />
                  {intl.formatMessage({
                    id: 'admin.helpCenter.category',
                    defaultMessage: 'Category',
                  })}
                </button>
              )}
            </>
          )}

          {activeMenu === 'status' &&
            statusOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={MENU_ITEM_CLASS}
                onClick={() => {
                  onSetStatus(opt.id)
                  setOpen(false)
                }}
              >
                {opt.label}
              </button>
            ))}

          {activeMenu === 'category' && (
            <div className="max-h-[220px] overflow-y-auto">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={MENU_ITEM_CLASS}
                  onClick={() => {
                    onSetCategory(cat.id)
                    setOpen(false)
                  }}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
