import { useCallback } from 'react'
import { toast } from 'sonner'
import { useIntl } from 'react-intl'
import { uploadFile, checkFileBeforeUpload } from '@/lib/client/files/upload-file'
import type { UploadedFile } from '@/lib/shared/conversation/types'

/**
 * Upload an attachment for a SUGGESTION (CT-503).
 *
 * WHY A HOOK RATHER THAN A CALL SITE PER SURFACE: the endpoint depends on WHO is posting. An
 * admin or agent posts through `/api/upload/file`, which authenticates a dashboard session; a
 * portal visitor posts through `/api/portal/files`, which authenticates a portal session and
 * applies the visitor's own rate limit and blocked-person rules. Each route rejects the other
 * identity, so the caller must not guess - it passes the identity it already knows it has.
 *
 * WHY NOT `toastError` FROM `lib/client/error-notice`: this hook runs on the PUBLIC feedback
 * form too, and importing that module there pulled `error-notice` (and its `describe-error`
 * and `error-text` dependencies) into the widget bundle: the perf gate caught it as
 * `ui:widget-load jsKB=763.3 over its ceiling of 747.9`, plus one extra request on three
 * journeys. The public composer already reports failures with `sonner` directly, so this
 * keeps the same light dependency the surrounding surface uses.
 *
 * The same client-side pre-check every other upload surface uses runs first, so an oversized
 * or empty file is refused instantly instead of after a long upload; the server re-checks
 * regardless, and the server's answer is what the document records.
 *
 * Returns `null` on failure (with a toast already shown), so the editor's `insertMedia`
 * resolves `false` and does not insert a node pointing at nothing.
 */
export function usePostFileUpload(opts: { scope: 'dashboard' | 'portal' }) {
  const intl = useIntl()
  const { scope } = opts
  const endpoint = scope === 'portal' ? '/api/portal/files' : '/api/upload/file'

  return useCallback(
    async (file: File): Promise<UploadedFile | null> => {
      const preCheck = checkFileBeforeUpload(file)
      if (preCheck) {
        toast.error(preCheck.message)
        return null
      }
      try {
        return await uploadFile(file, { endpoint })
      } catch (err) {
        // The upload route's own wording is preferred when it sent one (a refusal reason, a
        // size cap), because it knows why it refused.
        toast.error(
          err instanceof Error && err.message
            ? err.message
            : intl.formatMessage({
                id: 'files.upload.failed',
                defaultMessage: "Couldn't upload the file. Try again.",
              })
        )
        return null
      }
    },
    [endpoint, intl]
  )
}
