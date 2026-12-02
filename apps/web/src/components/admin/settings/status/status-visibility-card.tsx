import { SettingsCard } from '@/components/admin/settings/settings-card'
import { VISIBILITY_LABELS, VisibilityTiles } from '@/components/admin/settings/visibility-tiles'
import { SegmentMultiSelect } from '@/components/admin/segments/segment-multi-select'
import { useSegments } from '@/lib/client/hooks/use-segments-queries'
import type { StatusAudience, StatusSettings } from '@/lib/shared/status-settings'
import type { IntlShape } from 'react-intl'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

interface StatusVisibilityCardProps {
  settings: StatusSettings
  onChange: (patch: Partial<StatusSettings>) => void
  disabled?: boolean
}

/** One audience tile: English (the default message) beside its catalog id. */
const AUDIENCE_OPTIONS: Array<{
  value: StatusAudience
  titleId: string
  title: string
  descriptionId: string
  description: string
}> = [
  {
    value: 'public',
    titleId: 'admin.settings.status.visibility.everyone',
    title: VISIBILITY_LABELS.everyone,
    descriptionId: 'admin.settings.status.visibility.publicDescription',
    description: 'Anyone who can reach your portal, with an RSS feed',
  },
  {
    value: 'authenticated',
    titleId: 'admin.settings.status.visibility.signedIn',
    title: VISIBILITY_LABELS.signedIn,
    descriptionId: 'admin.settings.status.visibility.signedInDescription',
    description: 'Only users signed in to your portal',
  },
  {
    value: 'segments',
    titleId: 'admin.settings.status.visibility.segments',
    title: VISIBILITY_LABELS.segments,
    descriptionId: 'admin.settings.status.visibility.segmentsDescription',
    description: 'Only signed-in users in the segments you choose',
  },
]

/** Resolve the tiles' labels through intl (used inside the component). */
const audienceOptions = (intl: IntlShape) =>
  AUDIENCE_OPTIONS.map((o) => ({
    value: o.value,
    title: intl.formatMessage({ id: o.titleId, defaultMessage: o.title }),
    description: intl.formatMessage({ id: o.descriptionId, defaultMessage: o.description }),
  }))

export function StatusVisibilityCard({ settings, onChange, disabled }: StatusVisibilityCardProps) {
  const intl = useOptionalIntl()
  const segmentsQuery = useSegments()

  return (
    <SettingsCard
      title={intl.formatMessage({
        id: 'admin.settings.status.visibility.title',
        defaultMessage: 'Visibility',
      })}
      description={intl.formatMessage({
        id: 'admin.settings.status.visibility.description',
        defaultMessage: 'Who can view the status page.',
      })}
    >
      <div className="space-y-3">
        <VisibilityTiles
          name="status-audience"
          value={settings.audience}
          onChange={(audience) => onChange({ audience })}
          options={audienceOptions(intl)}
          disabled={disabled}
        />
        {settings.audience === 'segments' &&
          (segmentsQuery.isLoading ? (
            <p className="text-xs text-muted-foreground">
              {intl.formatMessage({
                id: 'admin.settings.status.visibility.loadingSegments',
                defaultMessage: 'Loading segments…',
              })}
            </p>
          ) : (
            <SegmentMultiSelect
              segments={segmentsQuery.data ?? []}
              value={settings.allowedSegmentIds}
              onChange={(next) => onChange({ allowedSegmentIds: next })}
              disabled={disabled}
              ariaLabel={intl.formatMessage({
                id: 'admin.settings.status.visibility.segmentsAria',
                defaultMessage: 'Status page allowed segments',
              })}
            />
          ))}
      </div>
    </SettingsCard>
  )
}
