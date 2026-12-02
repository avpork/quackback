import { INLINE_LINK } from '@/components/admin/settings/inline-link'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

/** The rules the SLA clock engine follows, one click away from the Default policy row. */
export function SlaRulesPopover() {
  const intl = useOptionalIntl()
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={`${INLINE_LINK} text-[13px]`}>
          {intl.formatMessage({
            id: 'admin.settings.workspace.slaRules.title',
            defaultMessage: 'How SLAs apply',
          })}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96">
        <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
          <li>
            {intl.formatMessage({
              id: 'admin.settings.workspace.slaRules.defaultPolicy',
              defaultMessage:
                'A default policy can be applied when a conversation starts. Workflows can still apply a different policy through the Apply SLA action.',
            })}
          </li>
          <li>
            {intl.formatMessage({
              id: 'admin.settings.workspace.slaRules.oneActive',
              defaultMessage:
                'A conversation carries one active SLA. Applying another policy replaces it and restarts the reply clocks; re-applying the same policy keeps the elapsed time.',
            })}
          </li>
          <li>
            {intl.formatMessage({
              id: 'admin.settings.workspace.slaRules.timeToResolve',
              defaultMessage:
                'The time-to-resolve target runs on the linked customer ticket, not the conversation. A workflow applies it (Apply SLA, Linked ticket), or it is applied automatically when a customer ticket is linked to a conversation that already carries the policy.',
            })}
          </li>
          <li>
            {intl.formatMessage({
              id: 'admin.settings.workspace.slaRules.snapshot',
              defaultMessage:
                'Targets are snapshotted at apply time. Editing a policy affects future applications only, never clocks already running.',
            })}
          </li>
          <li>
            {intl.formatMessage({
              id: 'admin.settings.workspace.slaRules.officeHours',
              defaultMessage:
                'Clocks count only your workspace office hours when they are configured, and holidays pause them too. Otherwise they run around the clock.',
            })}
          </li>
          <li>
            {intl.formatMessage({
              id: 'admin.settings.workspace.slaRules.archived',
              defaultMessage:
                'Archived policies can no longer be applied, but they stay on conversations that already carry them and in reports.',
            })}
          </li>
        </ul>
      </PopoverContent>
    </Popover>
  )
}
