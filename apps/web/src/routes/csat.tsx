/**
 * Public CSAT-over-email landing page. The emailed links carry
 * `?token=...&rating=N`; the loader only VALIDATES the token (read-only) and
 * the page renders the five faces with the linked rating preselected — the
 * rating is recorded exclusively on an in-page face click. Recording on page
 * load would let corporate mail scanners (which prefetch every link in an
 * email) silently submit and latest-wins-overwrite ratings, so the human
 * click is the write signal, exactly like the widget's own CSAT block.
 */
import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { z } from 'zod'
import { CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/solid'
import { recordCsatViaTokenFn, validateCsatEmailTokenFn } from '@/lib/server/functions/csat-email'
import { CSAT_FACES } from '@/lib/shared/db-types'
import { cn } from '@/lib/shared/utils'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

/** The emailed face, 1 to 5, or nothing to preselect. */
function faceFrom(value: unknown): number | undefined {
  const n =
    typeof value === 'number' ? value : typeof value === 'string' && value ? Number(value) : NaN
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : undefined
}

// The router parses every search value as JSON before this runs, so the
// emailed `rating=4` arrives as the number 4 and a token of digits as a
// number. Neither param may fail validation: a refused search renders the
// error page, and every face link in the close and rating-request emails
// carries a rating. A rating that is not a face (out of range, malformed)
// opens the page with nothing preselected; a token that is not text reads as
// missing, which the loader shows as its own friendly state.
const searchSchema = z.object({
  token: z
    .unknown()
    .transform((v) =>
      typeof v === 'string'
        ? v
        : typeof v === 'number' && Number.isFinite(v)
          ? String(v)
          : undefined
    )
    .optional(),
  rating: z.unknown().transform(faceFrom).optional(),
})

type CsatLoaderResult = { ok: true } | { ok: false; error: 'missing' | 'invalid' }

export const Route = createFileRoute('/csat')({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ token: search.token }),
  loader: async ({ deps }): Promise<CsatLoaderResult> => {
    if (!deps.token) return { ok: false, error: 'missing' }
    const { valid } = await validateCsatEmailTokenFn({ data: { token: deps.token } })
    return valid ? { ok: true } : { ok: false, error: 'invalid' }
  },
  component: CsatPage,
})

function CsatPage() {
  const result = Route.useLoaderData()
  const { token, rating } = Route.useSearch()

  if (!result.ok) return <ErrorView error={result.error} />
  return <RateView token={token!} linkedRating={rating} />
}

/** The rate-then-thank flow: faces first (linked rating preselected but NOT
 *  recorded), a face click records, then the thanks state offers an optional
 *  comment through the same token-validated fn (recordCsat's latest-wins path
 *  covers the rating-then-comment follow-up, same as the widget's own
 *  two-POST CSAT flow). */
function RateView({ token, linkedRating }: { token: string; linkedRating?: number }) {
  const intl = useOptionalIntl()
  const [recorded, setRecorded] = useState<number | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [rateError, setRateError] = useState(false)
  // The conversation was reopened after the email went out: a rating is only
  // taken once it is resolved again, so the faces give way to a plain note.
  const [reopened, setReopened] = useState(false)
  const [comment, setComment] = useState('')
  const [commentSaved, setCommentSaved] = useState(false)
  const [commentError, setCommentError] = useState(false)

  const rate = async (rating: number) => {
    if (submitting) return
    setSubmitting(true)
    setRateError(false)
    try {
      const result = await recordCsatViaTokenFn({ data: { token, rating } })
      if (result.success) setRecorded(rating)
      else if (result.error === 'open') setReopened(true)
      else setRateError(true)
    } catch {
      setRateError(true)
    } finally {
      setSubmitting(false)
    }
  }

  const submitComment = async () => {
    if (!recorded || !comment.trim() || submitting) return
    setSubmitting(true)
    setCommentError(false)
    try {
      const result = await recordCsatViaTokenFn({
        data: { token, rating: recorded, comment: comment.trim() },
      })
      if (result.success) setCommentSaved(true)
      else if (result.error === 'open') setReopened(true)
      else setCommentError(true)
    } catch {
      setCommentError(true)
    } finally {
      setSubmitting(false)
    }
  }

  if (reopened) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center p-4 bg-background">
        <div className="w-full max-w-md space-y-2 text-center">
          <h1 className="text-xl font-semibold text-foreground">
            {intl.formatMessage({
              id: 'portal.csat.reopened.title',
              defaultMessage: 'This conversation is open again',
            })}
          </h1>
          <p className="text-sm text-muted-foreground">
            {intl.formatMessage({
              id: 'portal.csat.reopened.body',
              defaultMessage: 'You can rate it once it has been resolved.',
            })}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 bg-background">
      <div className="w-full max-w-md space-y-6">
        {recorded && (
          <div className="flex justify-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
              <CheckCircleIcon className="h-8 w-8 text-green-600 dark:text-green-400" />
            </div>
          </div>
        )}

        <div className="text-center space-y-2">
          <h1 className="text-xl font-semibold text-foreground">
            {recorded
              ? intl.formatMessage({
                  id: 'portal.csat.thanks.title',
                  defaultMessage: 'Thanks for the feedback',
                })
              : intl.formatMessage({
                  id: 'portal.csat.rate.title',
                  defaultMessage: 'How did we do?',
                })}
          </h1>
          <p className="text-sm text-muted-foreground">
            {recorded
              ? intl.formatMessage({
                  id: 'portal.csat.thanks.body',
                  defaultMessage: 'Your rating has been recorded.',
                })
              : intl.formatMessage({
                  id: 'portal.csat.rate.body',
                  defaultMessage: 'Tap a face to confirm your rating.',
                })}
          </p>
        </div>

        {!recorded && (
          <div className="space-y-2">
            <div className="flex justify-center gap-3">
              {CSAT_FACES.map((face, i) => {
                const rating = i + 1
                return (
                  <button
                    key={rating}
                    type="button"
                    disabled={submitting}
                    onClick={() => rate(rating)}
                    aria-label={intl.formatMessage(
                      { id: 'widget.messenger.csat.rateAria', defaultMessage: 'Rate {n} of 5' },
                      { n: rating }
                    )}
                    className={cn(
                      'flex h-12 w-12 items-center justify-center rounded-full text-2xl transition-transform hover:scale-110 disabled:opacity-40',
                      linkedRating === rating ? 'bg-primary/10 ring-2 ring-ring' : 'hover:bg-muted'
                    )}
                  >
                    {face}
                  </button>
                )
              })}
            </div>
            {rateError && (
              <p className="text-center text-sm text-red-600 dark:text-red-400">
                {intl.formatMessage({
                  id: 'portal.auth.error.generic',
                  defaultMessage: 'Something went wrong. Please try again.',
                })}
              </p>
            )}
          </div>
        )}

        {recorded && !commentSaved && (
          <div className="space-y-2">
            <Textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={2000}
              placeholder={intl.formatMessage({
                id: 'portal.csat.comment.placeholder',
                defaultMessage: "Anything you'd like to add? (optional)",
              })}
              className="min-h-24"
            />
            {commentError && (
              <p className="text-center text-sm text-red-600 dark:text-red-400">
                {intl.formatMessage({
                  id: 'portal.auth.error.generic',
                  defaultMessage: 'Something went wrong. Please try again.',
                })}
              </p>
            )}
            <div className="flex justify-center">
              <Button
                type="button"
                onClick={submitComment}
                disabled={!comment.trim() || submitting}
              >
                {submitting
                  ? intl.formatMessage({
                      id: 'portal.csat.comment.sending',
                      defaultMessage: 'Sending…',
                    })
                  : intl.formatMessage({
                      id: 'portal.csat.comment.send',
                      defaultMessage: 'Send comment',
                    })}
              </Button>
            </div>
          </div>
        )}

        {commentSaved && (
          <p className="text-center text-sm text-muted-foreground">
            {intl.formatMessage({
              id: 'portal.csat.comment.saved',
              defaultMessage: 'Thanks, your comment has been added.',
            })}
          </p>
        )}
      </div>
    </div>
  )
}

function ErrorView({ error }: { error: string }) {
  const intl = useOptionalIntl()
  const { titleId, title, messageId, message } = getErrorContent(error)

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 bg-background">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/30">
            <XCircleIcon className="h-8 w-8 text-red-600 dark:text-red-400" />
          </div>
        </div>

        <div className="text-center space-y-2">
          <h1 className="text-xl font-semibold text-foreground">
            {intl.formatMessage({ id: titleId, defaultMessage: title })}
          </h1>
          <p className="text-sm text-muted-foreground">
            {intl.formatMessage({ id: messageId, defaultMessage: message })}
          </p>
        </div>
      </div>
    </div>
  )
}

function getErrorContent(error: string): {
  titleId: string
  title: string
  messageId: string
  message: string
} {
  switch (error) {
    case 'missing':
      return {
        titleId: 'portal.csat.error.missing.title',
        title: 'Missing Link',
        messageId: 'portal.csat.error.missing.body',
        message: 'This link is missing some information. Please use the link from your email.',
      }
    case 'invalid':
    default:
      return {
        titleId: 'portal.csat.error.expired.title',
        title: 'Link Expired',
        messageId: 'portal.csat.error.expired.body',
        message: 'This rating link has expired or is no longer valid.',
      }
  }
}
