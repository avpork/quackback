import type { ElementType } from 'react'
import { cn } from '@/lib/shared/utils'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

/** One consistent empty state for every analytics widget — same height, same
 *  centered treatment, so sections don't jump as you switch between them.
 *  `messageId` names the message; `message` stays as its English beside it,
 *  which is also what still renders when no id is given. */
export function AnalyticsEmpty({
  icon: Icon,
  messageId,
  message,
  className,
}: {
  icon?: ElementType
  messageId?: string
  message: string
  className?: string
}) {
  const intl = useOptionalIntl()
  return (
    <div
      className={cn(
        'flex h-40 flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground',
        className
      )}
    >
      {Icon && <Icon className="h-6 w-6 opacity-40" aria-hidden />}
      <p>{messageId ? intl.formatMessage({ id: messageId, defaultMessage: message }) : message}</p>
    </div>
  )
}
