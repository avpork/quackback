import { Button } from '@/components/ui/button'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

/** A failed analytics query: what could not be loaded, with a retry. */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const intl = useOptionalIntl()
  return (
    <div className="flex items-center justify-between gap-3 px-6 py-4">
      <p role="alert" className="text-sm text-destructive">
        {message}
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {intl.formatMessage({
          id: 'admin.settings.integrations.syncHistory.action.retry',
          defaultMessage: 'Try again',
        })}
      </Button>
    </div>
  )
}
