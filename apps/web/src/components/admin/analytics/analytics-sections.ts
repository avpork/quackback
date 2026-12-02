import type { ElementType } from 'react'
import { ChartBarIcon, UsersIcon, GlobeAltIcon, SparklesIcon } from '@heroicons/react/24/solid'
import { ENTITY_ICONS } from '@/components/admin/entity-icon'

export type Section =
  'overview' | 'visitors' | 'feedback' | 'support' | 'ai' | 'changelog' | 'users'

export interface SectionNavItem {
  key: Section
  /** Message id naming the section; the sidebar and the mobile switcher format it. */
  labelId: string
  /** The section's English, kept beside `labelId` for the default-messages guard. */
  label: string
  icon: ElementType
}

export const SECTION_NAV_ITEMS: SectionNavItem[] = [
  {
    key: 'overview',
    labelId: 'admin.analytics.section.overview',
    label: 'Overview',
    icon: ChartBarIcon,
  },
  {
    key: 'visitors',
    labelId: 'admin.analytics.section.visitors',
    label: 'Visitors',
    icon: GlobeAltIcon,
  },
  {
    key: 'feedback',
    labelId: 'admin.nav.feedback',
    label: 'Feedback',
    icon: ENTITY_ICONS.post,
  },
  {
    key: 'support',
    labelId: 'admin.nav.support',
    label: 'Support',
    icon: ENTITY_ICONS.conversation,
  },
  { key: 'ai', labelId: 'admin.analytics.section.ai', label: 'Quackback AI', icon: SparklesIcon },
  {
    key: 'changelog',
    labelId: 'admin.nav.changelog',
    label: 'Changelog',
    icon: ENTITY_ICONS.changelog,
  },
  { key: 'users', labelId: 'admin.nav.users', label: 'Users', icon: UsersIcon },
]

/** The section a `?section=` value names; anything unknown opens the overview. */
export function parseSection(value: unknown): Section {
  return SECTION_NAV_ITEMS.find((i) => i.key === value)?.key ?? 'overview'
}

/** The section a `?section=` value names, or undefined when it names none. */
export function sectionSearchValue(value: unknown): Section | undefined {
  return SECTION_NAV_ITEMS.find((i) => i.key === value)?.key
}
