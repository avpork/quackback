import { Link } from '@tanstack/react-router'
import { usePermission } from '@/lib/client/hooks/use-permission'
import { PERMISSIONS } from '@/lib/shared/permissions'
import { cn } from '@/lib/shared/utils'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

type QuinnBucket = 'resolved' | 'escalated' | 'pending'

/** Quinn-view outcome sub-filter. */
const QUINN_BUCKETS: {
  value: QuinnBucket | undefined
  labelId: string
  label: string
}[] = [
  { value: undefined, labelId: 'inbox.filter.all', label: 'All' },
  { value: 'pending', labelId: 'admin.inbox.aiOutcome.pending', label: 'Pending' },
  { value: 'escalated', labelId: 'admin.inbox.aiOutcome.escalated', label: 'Escalated' },
  { value: 'resolved', labelId: 'admin.inbox.resolved', label: 'Resolved' },
]

/**
 * The header of the Quinn activity view: the outcome sub-filter, and for
 * assistant managers a link to the Agent settings.
 */
export function QuinnViewHeader({
  value,
  counts,
  onChange,
}: {
  value?: QuinnBucket
  counts?: { resolved: number; escalated: number; pending: number }
  onChange: (value?: QuinnBucket) => void
}) {
  const canConfigure = usePermission(PERMISSIONS.AI_CUSTOMER_MANAGE)
  const intl = useOptionalIntl()
  const countFor = (v?: QuinnBucket): number | undefined => {
    if (!counts) return undefined
    return v ? counts[v] : counts.resolved + counts.escalated + counts.pending
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2 pt-1">
      {QUINN_BUCKETS.map((b) => {
        const active = value === b.value
        const n = countFor(b.value)
        return (
          <button
            key={b.label}
            type="button"
            onClick={() => onChange(b.value)}
            className={cn(
              'flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium transition-colors',
              active
                ? 'bg-primary/15 text-primary'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            {intl.formatMessage({ id: b.labelId, defaultMessage: b.label })}
            {n != null && <span className="tabular-nums opacity-70">{n}</span>}
          </button>
        )
      })}
      {canConfigure && (
        <Link
          to="/admin/settings/agent"
          className="ms-auto rounded-full px-2.5 py-1 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          {intl.formatMessage({
            id: 'admin.inbox.quinn.configureAgent',
            defaultMessage: 'Configure the agent',
          })}
        </Link>
      )}
    </div>
  )
}
