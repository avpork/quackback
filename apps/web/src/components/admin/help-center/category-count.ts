import type { IntlShape } from 'react-intl'

/**
 * Format a category's article count for the admin tree.
 *
 * Leaf categories (direct === recursive) show a single number. Parent
 * categories whose articles live under sub-categories show "direct / total"
 * so editors can see both the category's own article count and the total
 * beneath it.
 */
export function formatCategoryCount(
  intl: IntlShape,
  direct: number,
  recursive: number
): string {
  if (direct === recursive) return String(direct)
  return intl.formatMessage(
    {
      id: 'admin.helpCenter.category.countOfTotal',
      defaultMessage: '{direct} / {total}',
    },
    { direct, total: recursive }
  )
}
