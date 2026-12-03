import { lazy, Suspense } from 'react'
import { useIntl } from 'react-intl'
import { PencilIcon } from '@heroicons/react/24/solid'
import {
  TITLE_MAX_LENGTH,
  TitleCharCounter,
  titleMaxLength,
} from '@/components/shared/auto-grow-textarea'
import type { FeedbackHeaderProps } from './feedback-header-animated'

// Defer framer-motion (~360KB minified) to a client-only chunk. The portal
// header is interactive — it expands on focus/click — so SSR only needs a
// static collapsed shell that matches the animated version's layout.
const FeedbackHeaderAnimated = lazy(() =>
  import('./feedback-header-animated').then((m) => ({ default: m.FeedbackHeaderAnimated }))
)

/**
 * The longest title the SERVER accepts, and the value the loading composer's shell
 * holds to. Distinct from the field's input limit (`TITLE_MAX_LENGTH` in
 * `shared/auto-grow-textarea`, 80): this one bounds storage, so a draft handed in from a
 * search query is not silently cut to the input limit before the author has seen it.
 */
export const TITLE_STORE_MAX_LENGTH = 200

interface FallbackProps {
  /**
   * Makes the shell typeable (the loading feed's composer): the title and a
   * click are kept and handed to the real composer once it loads.
   */
  title?: string
  onTitleChange?: (title: string) => void
  onFocus?: () => void
}

export function FeedbackHeaderFallback({ title, onTitleChange, onFocus }: FallbackProps = {}) {
  const intl = useIntl()
  const value = title ?? ''
  return (
    <div data-qb-edit="colours" className="portal-card border rounded-lg mb-5 overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3.5">
        <div className="flex-shrink-0 w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center">
          <PencilIcon className="w-4 h-4 text-primary-ink" />
        </div>
        <div className="relative flex-1">
          <input
            type="text"
            placeholder={intl.formatMessage({
              id: 'portal.feedback.header.titlePlaceholder',
              defaultMessage: "What's on your mind?",
            })}
            readOnly={!onTitleChange}
            // Raised to the current length so a draft longer than the limit stays
            // editable here instead of becoming delete-only (see titleMaxLength).
            maxLength={titleMaxLength(value.length)}
            value={onTitleChange ? title : undefined}
            onChange={onTitleChange && ((event) => onTitleChange(event.target.value))}
            onFocus={onFocus}
            aria-label={intl.formatMessage({
              id: 'portal.feedback.header.titleLabel',
              defaultMessage: 'Short suggestion name',
            })}
            className="w-full bg-transparent border-0 outline-none text-foreground font-semibold placeholder:text-muted-foreground placeholder:font-normal"
          />
          {onTitleChange && <TitleCharCounter length={value.length} limit={TITLE_MAX_LENGTH} />}
        </div>
      </div>
    </div>
  )
}

export function FeedbackHeader(props: FeedbackHeaderProps) {
  return (
    <Suspense fallback={<FeedbackHeaderFallback />}>
      <FeedbackHeaderAnimated {...props} />
    </Suspense>
  )
}
