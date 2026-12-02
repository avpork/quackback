import { useOptionalIntl } from '@/components/ui/use-optional-intl'
/** The `show_reply_time` block editor: no configuration — the copy is fixed,
 *  office-hours-derived (reply-time-message.ts, server-side), so this is a
 *  preview of both variants rather than a form. */
export function ReplyTimeEditor() {
  const intl = useOptionalIntl()
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {' '}
        {intl.formatMessage({
          id: 'admin.automation.inspector.postsAQuietSystemStyleLineDerivedFromYourOffic',
          defaultMessage:
            'Posts a quiet system-style line derived from your office hours, then continues immediately. No configuration. The copy is fixed:',
        })}{' '}
      </p>
      <div className="space-y-2 rounded-md border bg-muted/30 p-2.5 text-xs">
        <div className="flex items-start gap-1.5">
          <span className="mt-0.5 size-1.5 shrink-0 rounded-full bg-success" />
          <span>
            {intl.formatMessage({
              id: 'admin.automation.inspector.wereOnlineTypicallyRepliesInUnderAnHour',
              defaultMessage: 'We’re online, typically replies in under an hour.',
            })}
          </span>
        </div>
        <div className="flex items-start gap-1.5">
          <span className="mt-0.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/50" />
          <span>
            {' '}
            {intl.formatMessage({
              id: 'admin.automation.inspector.wereAwayRightNowWellGetBackToYouAsSoonAsWereBa',
              defaultMessage:
                'We’re away right now. We’ll get back to you as soon as we’re back online.',
            })}{' '}
          </span>
        </div>
      </div>
    </div>
  )
}
