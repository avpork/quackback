import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { Section, SectionNavItem } from './analytics-sections'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

interface AnalyticsSectionSelectProps {
  items: SectionNavItem[]
  value: Section
  onChange: (section: Section) => void
}

/** Mobile / tablet section switcher. The desktop sidebar nav is the source of
 *  truth on large screens; below `lg` this stands in for it so no section is
 *  ever unreachable. */
export function AnalyticsSectionSelect({ items, value, onChange }: AnalyticsSectionSelectProps) {
  const intl = useOptionalIntl()
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Section)}>
      <SelectTrigger
        size="sm"
        className="w-44"
        aria-label={intl.formatMessage({
          id: 'admin.analytics.sectionSelect.label',
          defaultMessage: 'Section',
        })}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map(({ key, labelId, label, icon: Icon }) => (
          <SelectItem key={key} value={key}>
            <span className="flex items-center gap-2">
              <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              {intl.formatMessage({ id: labelId, defaultMessage: label })}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
