import { useCallback } from 'react'
import {
  MAX_FILE_SIZE,
  isAllowedImageType,
  isAllowedMediaType,
  maxMediaFileSize,
  resolveVideoMimeType,
} from '@/lib/shared/storage-config'
import { checkFileBeforeUpload, uploadFile } from '@/lib/client/files/upload-file'
// `errorText` rather than `toastError` from error-notice: this module is reachable from the
// WIDGET, and error-notice would pull `describe-error` into that bundle as a new chunk. The
// perf gate budgets `requests` with almost no tolerance, and `errorText` is already in the
// widget (widget-comment-form.tsx uses it for exactly this purpose).
import { errorText } from '@/lib/client/error-text'
import { useOptionalIntl } from '@/lib/client/use-optional-intl'
import { toast } from 'sonner'
import type { UploadedFile } from '@/lib/shared/conversation/types'

interface UseImageUploadOptions {
  prefix?: string
  endpoint?: string
  extraHeaders?: () => HeadersInit
  onStart?: () => void
  onSuccess?: (url: string) => void
  onError?: (error: Error) => void
}

type FileValidator = (file: File) => Error | null

/** Client-side type/size check shared by every upload flavour; null when uploadable. */
export function validateImageFile(file: File): Error | null {
  if (!isAllowedImageType(file.type)) {
    return new Error(`Invalid file type: ${file.type}. Allowed types: JPEG, PNG, GIF, WebP.`)
  }
  if (file.size > MAX_FILE_SIZE) {
    return new Error(`File too large. Maximum size is ${MAX_FILE_SIZE / 1024 / 1024}MB.`)
  }
  return null
}

export function validateMediaFile(file: File): Error | null {
  const contentType = isAllowedImageType(file.type)
    ? file.type
    : resolveVideoMimeType(file.type, file.name)
  if (!contentType || !isAllowedMediaType(contentType)) {
    return new Error(
      'Invalid file type. Allowed types: JPEG, PNG, GIF, WebP, AVIF, MP4, WebM, MOV, M4V.'
    )
  }
  const maxBytes = maxMediaFileSize(contentType)
  if (file.size > maxBytes) {
    return new Error(`File too large. Maximum size is ${maxBytes / 1024 / 1024}MB.`)
  }
  return null
}

type FileNormalizer = (file: File) => File

function normalizeMediaFile(file: File): File {
  const contentType = resolveVideoMimeType(file.type, file.name)
  if (!contentType || contentType === file.type) return file
  return new File([file], file.name, { type: contentType, lastModified: file.lastModified })
}

function useFileUpload(
  options: UseImageUploadOptions,
  validate: FileValidator,
  normalize: FileNormalizer = (file) => file
) {
  const {
    prefix = 'uploads',
    endpoint = '/api/upload/image',
    extraHeaders,
    onStart,
    onSuccess,
    onError,
  } = options

  const upload = useCallback(
    async (file: File): Promise<string> => {
      file = normalize(file)
      const invalid = validate(file)
      if (invalid) {
        onError?.(invalid)
        throw invalid
      }

      onStart?.()

      try {
        const ext = file.type.split('/')[1] || 'png'
        const namedFile = file.name
          ? file
          : new File([file], `paste-${Date.now()}.${ext}`, { type: file.type })

        const formData = new FormData()
        formData.append('file', namedFile)
        formData.append('prefix', prefix)

        const response = await fetch(endpoint, {
          method: 'POST',
          body: formData,
          headers: extraHeaders?.(),
        })

        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string }
          throw new Error(data.error || `Upload failed: ${response.statusText}`)
        }

        const { publicUrl } = (await response.json()) as { publicUrl: string }
        onSuccess?.(publicUrl)
        return publicUrl
      } catch (err) {
        const error = err instanceof Error ? err : new Error('Upload failed')
        onError?.(error)
        throw error
      }
    },
    [prefix, endpoint, extraHeaders, onStart, onSuccess, onError, validate, normalize]
  )

  return { upload }
}

export function useImageUpload(options: UseImageUploadOptions = {}) {
  return useFileUpload(options, validateImageFile)
}

export function useMediaUpload(options: UseImageUploadOptions = {}) {
  return useFileUpload(options, validateMediaFile, normalizeMediaFile)
}

export function useChangelogImageUpload(
  options: Omit<UseImageUploadOptions, 'prefix' | 'endpoint' | 'extraHeaders'> = {}
) {
  return useImageUpload({ ...options, prefix: 'changelog-images' })
}

export function usePostImageUpload(
  options: Omit<UseImageUploadOptions, 'prefix' | 'endpoint' | 'extraHeaders'> = {}
) {
  return useImageUpload({ ...options, prefix: 'post-images' })
}

export function usePostMediaUpload(
  options: Omit<UseImageUploadOptions, 'prefix' | 'endpoint' | 'extraHeaders'> = {}
) {
  return useMediaUpload({ ...options, prefix: 'post-media', endpoint: '/api/upload/image' })
}

export function usePortalImageUpload(
  options: Omit<UseImageUploadOptions, 'prefix' | 'endpoint' | 'extraHeaders'> = {}
) {
  return useImageUpload({ ...options, endpoint: '/api/portal/upload' })
}

export function usePortalMediaUpload(
  options: Omit<UseImageUploadOptions, 'prefix' | 'endpoint' | 'extraHeaders'> = {}
) {
  return useMediaUpload({ ...options, prefix: 'portal-media', endpoint: '/api/portal/upload' })
}

/**
 * CT-503: upload an attachment for a SUGGESTION - the path a PDF takes.
 *
 * WHY IT LIVES HERE RATHER THAN IN ITS OWN MODULE: the perf gate budgets `requests` with
 * almost no tolerance, and a NEW module is a NEW chunk on every surface that imports it. A
 * separate `use-post-file-upload.ts` cost the widget one extra request
 * (`ui:widget-load requests=168 over its ceiling of 167`). This module is already reachable
 * from the widget and the portal, so the hook adds no request at all.
 *
 * WHY THE ENDPOINT IS A PARAMETER: it depends on WHO is posting. An admin or agent posts
 * through `/api/upload/file`, which authenticates a dashboard session; a portal visitor posts
 * through `/api/portal/files`, which authenticates a portal session and applies the visitor's
 * own rate limit and blocked-person rules. Each route rejects the other identity, so the
 * caller must not guess - it passes the identity it already knows it has.
 */
export function usePostFileUpload(scope: 'dashboard' | 'portal') {
  const intl = useOptionalIntl()
  const endpoint = scope === 'portal' ? '/api/portal/files' : '/api/upload/file'

  return useCallback(
    async (file: File): Promise<UploadedFile | null> => {
      const failure = intl.formatMessage({
        id: 'files.upload.failed',
        defaultMessage: "Couldn't upload the file. Try again.",
      })
      const preCheck = checkFileBeforeUpload(file)
      if (preCheck) {
        // `errorText`, not the raw `preCheck.message`: a caught error's own wording can be a
        // technical string, and the project's rule (oxlint no-raw-error-message) is to
        // describe it for people.
        toast.error(errorText(preCheck, failure))
        return null
      }
      try {
        return await uploadFile(file, { endpoint })
      } catch (err) {
        toast.error(errorText(err, failure))
        return null
      }
    },
    [endpoint, intl]
  )
}

// The widget flavour lives in `@/components/widget/use-widget-image-upload`:
// it needs the widget auth context to mint a session before uploading.
