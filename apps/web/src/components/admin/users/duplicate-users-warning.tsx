/**
 * Possible-duplicates warning on a portal person's profile.
 *
 * Flags other principals that share an address or carry a near-identical
 * display name, and gives the admin the merge entry point: a lead match can
 * be folded into the profile being viewed (merge direction is strictly
 * lead → user, enforced server-side); an identified-user match can only be
 * inspected — user→user merge does not exist. The component renders nothing
 * when there are no matches, so profiles without duplicates look unchanged.
 */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowPathIcon, ExclamationTriangleIcon } from '@heroicons/react/24/solid'
import { toast } from 'sonner'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { listDuplicateUsersFn, type DuplicatePrincipalMatch } from '@/lib/server/functions/admin'
import { useMergeLeadIntoUser } from '@/lib/client/mutations'
import type { PrincipalId } from '@quackback/ids'
import { toastError } from '@/lib/client/error-notice'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

interface DuplicateUsersWarningProps {
  /** The profile being viewed (the merge target for lead matches). */
  principalId: PrincipalId
  currentName: string | null
  /** people.manage gate — without it the warning is read-only. */
  canManage: boolean
}

const REASON_LABEL: Record<DuplicatePrincipalMatch['reasons'][number], { en: string; id: string }> = {
  email: { en: 'Same email', id: 'admin.users.duplicates.sameEmail' },
  name: { en: 'Similar name', id: 'admin.users.duplicates.similarName' },
}

export function DuplicateUsersWarning({
  principalId,
  currentName,
  canManage,
}: DuplicateUsersWarningProps) {
  const queryClient = useQueryClient()
  const intl = useOptionalIntl()
  const mergeLead = useMergeLeadIntoUser()
  const [mergeTarget, setMergeTarget] = useState<DuplicatePrincipalMatch | null>(null)

  const duplicates = useQuery({
    queryKey: ['admin', 'user-duplicates', principalId],
    queryFn: () => listDuplicateUsersFn({ data: { principalId } }),
  })

  const matches = duplicates.data ?? []
  if (matches.length === 0) return null

  const confirmMerge = () => {
    if (!mergeTarget) return
    mergeLead.mutate(
      { principalId: mergeTarget.principalId, targetPrincipalId: principalId },
      {
        onSuccess: () => {
          toast.success(
            intl.formatMessage(
              {
                id: 'admin.users.duplicates.merged',
                defaultMessage: 'Merged {name} into {target}',
              },
              { name: mergeTarget.name, target: currentName || intl.formatMessage({ id: 'admin.users.duplicates.thisUser', defaultMessage: 'this user' }) }
            )
          )
          setMergeTarget(null)
          void queryClient.invalidateQueries({ queryKey: ['admin', 'user-duplicates'] })
        },
        onError: (error) => {
          toastError(
            error,
            intl.formatMessage({
              id: 'admin.users.duplicates.mergeFailed',
              defaultMessage: 'Failed to merge',
            })
          )
        },
      }
    )
  }

  return (
    <div className="rounded-lg border border-warning/40 bg-warning/10 p-3">
      <div className="flex items-center gap-2">
        <ExclamationTriangleIcon className="h-4 w-4 shrink-0 text-warning" />
        <h3 className="text-sm font-medium text-warning">
          {matches.length > 1
            ? intl.formatMessage({
                id: 'admin.users.duplicates.possibleMany',
                defaultMessage: 'Possible duplicates',
              })
            : intl.formatMessage({
                id: 'admin.users.duplicates.possibleOne',
                defaultMessage: 'Possible duplicate',
              })}
        </h3>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {matches.length === 1
          ? intl.formatMessage({
              id: 'admin.users.duplicates.oneOther',
              defaultMessage: 'Another profile may be the same person.',
            })
          : intl.formatMessage(
              {
                id: 'admin.users.duplicates.manyOthers',
                defaultMessage: '{count} other profiles may be the same person.',
              },
              { count: matches.length }
            )}
      </p>
      <div className="mt-2.5 space-y-1.5">
        {matches.map((match) => (
          <div
            key={match.principalId}
            className="flex items-center gap-2.5 rounded-md border border-border/50 bg-background/60 px-2.5 py-2"
          >
            <Avatar src={match.avatarUrl} name={match.name} className="h-7 w-7" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm text-foreground">{match.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {match.email ??
                  intl.formatMessage({
                    id: 'admin.users.card.noEmail',
                    defaultMessage: 'No email',
                  })}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              {match.isLead && (
                <Badge size="sm" variant="secondary">
                  {intl.formatMessage({ id: 'admin.users.card.lead', defaultMessage: 'Lead' })}
                </Badge>
              )}
              {match.reasons.map((reason) => (
                <Badge
                  key={reason}
                  size="sm"
                  variant="outline"
                  className="border-warning/40 text-warning"
                >
                  {intl.formatMessage({
                    id: REASON_LABEL[reason].id,
                    defaultMessage: REASON_LABEL[reason].en,
                  })}
                </Badge>
              ))}
            </span>
            {match.isLead && canManage ? (
              <Button
                size="sm"
                variant="outline"
                className="shrink-0"
                onClick={() => setMergeTarget(match)}
              >
                {intl.formatMessage({
                  id: 'admin.users.duplicates.merge',
                  defaultMessage: 'Merge…',
                })}
              </Button>
            ) : (
              <Button size="sm" variant="ghost" className="shrink-0" asChild>
                <Link to="/admin/users" search={{ selected: match.principalId }}>
                  {intl.formatMessage({
                    id: 'admin.users.duplicates.view',
                    defaultMessage: 'View',
                  })}
                </Link>
              </Button>
            )}
          </div>
        ))}
      </div>
      <ConfirmDialog
        open={mergeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setMergeTarget(null)
        }}
        title={intl.formatMessage(
          {
            id: 'admin.users.duplicates.mergeTitle',
            defaultMessage: 'Merge {name} into {target}?',
          },
          {
            name: mergeTarget?.name ??
              intl.formatMessage({
                id: 'admin.users.duplicates.thisLead',
                defaultMessage: 'this lead',
              }),
            target: currentName ||
              intl.formatMessage({
                id: 'admin.users.duplicates.thisUser',
                defaultMessage: 'this user',
              }),
          }
        )}
        description={intl.formatMessage({
          id: 'admin.users.duplicates.mergeBody',
          defaultMessage:
            "The lead's conversations, posts, comments and votes move to this user, and the lead disappears from the directory. This cannot be undone.",
        })}
        confirmLabel={intl.formatMessage({
          id: 'admin.users.duplicates.mergeConfirm',
          defaultMessage: 'Merge',
        })}
        isPending={mergeLead.isPending}
        onConfirm={confirmMerge}
      />
      {mergeLead.isPending && (
        <ArrowPathIcon className="mt-2 h-3.5 w-3.5 animate-spin text-muted-foreground" />
      )}
    </div>
  )
}
