'use client'

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  CheckIcon,
  EllipsisHorizontalIcon,
  ShieldCheckIcon,
  ShieldExclamationIcon,
  UserIcon,
  UserMinusIcon,
  ArrowRightOnRectangleIcon,
} from '@heroicons/react/24/solid'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import {
  updateMemberRoleFn,
  removeTeamMemberFn,
  forceSignOutUserFn,
} from '@/lib/server/functions/admin'
import { adminResetTwoFactorFn } from '@/lib/server/functions/admin-reset-two-factor'
import { settingsQueries } from '@/lib/client/queries/settings'
import { toastError } from '@/lib/client/error-notice'
import { usePermission } from '@/lib/client/hooks/use-permission'
import { PERMISSIONS } from '@/lib/shared/permissions'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

interface MemberActionsProps {
  principalId: string
  userId: string | null
  memberName: string
  memberRole: 'admin' | 'member'
  /** Resolved workspace assignment, when it differs from the legacy mapping. */
  assignedRoleId?: string | null
  isLastAdmin: boolean
  /** The viewer is an admin: only an admin grants Admin (role.grants.ts). */
  canGrantAdmin: boolean
}

/** The role choice staged in the confirm dialog. */
interface RoleChoice {
  role: 'admin' | 'member'
  roleId?: string
  label: string
}

export function MemberActions({
  principalId,
  userId,
  memberName,
  memberRole,
  assignedRoleId,
  isLastAdmin,
  canGrantAdmin,
}: MemberActionsProps) {
  const queryClient = useQueryClient()
  const intl = useOptionalIntl()
  const [isLoading, setIsLoading] = useState(false)
  const [pendingRole, setPendingRole] = useState<RoleChoice | null>(null)
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false)
  const [resetTfaDialogOpen, setResetTfaDialogOpen] = useState(false)
  const [forceSignOutDialogOpen, setForceSignOutDialogOpen] = useState(false)

  // Custom roles for the role section. Cached alongside the roles tab query.
  const { data: rolesData } = useQuery(settingsQueries.roles())
  const customRoles = (rolesData?.roles ?? []).filter((r) => !r.isSystem)

  const canChangeRole = !(memberRole === 'admin' && isLastAdmin)
  const canRemove = !(memberRole === 'admin' && isLastAdmin)
  // Two-factor reset and signing out everywhere are auth.manage actions.
  const canManageAuth = usePermission(PERMISSIONS.AUTH_MANAGE)

  const handleRoleChange = async () => {
    if (!pendingRole) return
    setIsLoading(true)
    try {
      await updateMemberRoleFn({
        data: { principalId, role: pendingRole.role, roleId: pendingRole.roleId },
      })
      await queryClient.invalidateQueries({ queryKey: ['settings', 'team'] })
      await queryClient.invalidateQueries({ queryKey: ['settings', 'roles'] })
    } catch (error) {
      toastError(
        error,
        intl.formatMessage({
          id: 'admin.team.member.roleUpdateFailed',
          defaultMessage: "Couldn't update role. Try again.",
        })
      )
    } finally {
      setIsLoading(false)
      setPendingRole(null)
    }
  }

  const handleRemove = async () => {
    setIsLoading(true)
    try {
      await removeTeamMemberFn({ data: { principalId } })
      await queryClient.invalidateQueries({ queryKey: ['settings', 'team'] })
    } catch (error) {
      toastError(
        error,
        intl.formatMessage({
          id: 'admin.team.member.removeFailed',
          defaultMessage: "Couldn't remove teammate. Try again.",
        })
      )
    } finally {
      setIsLoading(false)
      setRemoveDialogOpen(false)
    }
  }

  const handleResetTfa = async () => {
    if (!userId) return
    setIsLoading(true)
    try {
      await adminResetTwoFactorFn({ data: { userId } })
      await queryClient.invalidateQueries({ queryKey: ['settings', 'team'] })
    } catch (error) {
      toastError(
        error,
        intl.formatMessage({
          id: 'admin.team.member.resetTfaFailed',
          defaultMessage: "Couldn't reset two-factor authentication.",
        })
      )
    } finally {
      setIsLoading(false)
      setResetTfaDialogOpen(false)
    }
  }

  const handleForceSignOut = async () => {
    if (!userId) return
    setIsLoading(true)
    try {
      const result = await forceSignOutUserFn({ data: { userId } })
      toast.success(
        result.revokeCount
          ? intl.formatMessage(
              {
                id: 'admin.team.member.signedOutCount',
                defaultMessage:
                  'Signed {name} out of {count, plural, one {# session} other {# sessions}}.',
              },
              { name: memberName, count: result.revokeCount }
            )
          : intl.formatMessage(
              {
                id: 'admin.team.member.signedOutNone',
                defaultMessage: '{name} had no active sessions.',
              },
              { name: memberName }
            )
      )
      await queryClient.invalidateQueries({ queryKey: ['settings', 'team'] })
    } catch (error) {
      toastError(
        error,
        intl.formatMessage({
          id: 'admin.team.member.signOutFailed',
          defaultMessage: 'Failed to sign user out',
        })
      )
    } finally {
      setIsLoading(false)
      setForceSignOutDialogOpen(false)
    }
  }

  const holdsCustom = customRoles.some((r) => r.id === assignedRoleId)
  const isCurrent = (choice: { role: 'admin' | 'member'; roleId?: string }) =>
    choice.roleId ? assignedRoleId === choice.roleId : memberRole === choice.role && !holdsCustom

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={intl.formatMessage(
              { id: 'admin.team.member.actionsFor', defaultMessage: 'Actions for {name}' },
              { name: memberName }
            )}
            className="size-7 text-muted-foreground"
          >
            <EllipsisHorizontalIcon className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>
            {intl.formatMessage({
              id: 'admin.team.member.changeRole',
              defaultMessage: 'Change role',
            })}
          </DropdownMenuLabel>
          {canGrantAdmin && (
            <DropdownMenuItem
              className="gap-2"
              disabled={!canChangeRole || isCurrent({ role: 'admin' })}
              onClick={() =>
                setPendingRole({
                  role: 'admin',
                  label: intl.formatMessage({
                    id: 'admin.team.role.admin',
                    defaultMessage: 'Admin',
                  }),
                })
              }
            >
              <ShieldCheckIcon className="h-4 w-4" />
              {intl.formatMessage({ id: 'admin.team.role.admin', defaultMessage: 'Admin' })}
              {isCurrent({ role: 'admin' }) && <CheckIcon className="ml-auto h-3.5 w-3.5" />}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            className="gap-2"
            disabled={!canChangeRole || isCurrent({ role: 'member' })}
            onClick={() =>
              setPendingRole({
                role: 'member',
                label: intl.formatMessage({
                  id: 'admin.team.role.member',
                  defaultMessage: 'Member',
                }),
              })
            }
          >
            <UserIcon className="h-4 w-4" />
            {intl.formatMessage({ id: 'admin.team.role.member', defaultMessage: 'Member' })}
            {isCurrent({ role: 'member' }) && <CheckIcon className="ml-auto h-3.5 w-3.5" />}
          </DropdownMenuItem>
          {customRoles.length > 0 && (
            <>
              <DropdownMenuLabel className="text-muted-foreground">
                {intl.formatMessage({ id: 'admin.team.member.custom', defaultMessage: 'Custom' })}
              </DropdownMenuLabel>
              {customRoles.map((r) => (
                <DropdownMenuItem
                  key={r.id}
                  disabled={!canChangeRole || isCurrent({ role: 'member', roleId: r.id })}
                  onClick={() => setPendingRole({ role: 'member', roleId: r.id, label: r.name })}
                >
                  {r.name}
                  {isCurrent({ role: 'member', roleId: r.id }) && (
                    <CheckIcon className="ml-auto h-3.5 w-3.5" />
                  )}
                </DropdownMenuItem>
              ))}
            </>
          )}
          <DropdownMenuSeparator />
          {userId && canManageAuth ? (
            <DropdownMenuItem onClick={() => setResetTfaDialogOpen(true)} className="gap-2">
              <ShieldExclamationIcon className="h-4 w-4" />
              {intl.formatMessage({
                id: 'admin.team.member.resetTwoFactor',
                defaultMessage: 'Reset two-factor',
              })}
            </DropdownMenuItem>
          ) : null}
          {userId && canManageAuth ? (
            <DropdownMenuItem onClick={() => setForceSignOutDialogOpen(true)} className="gap-2">
              <ArrowRightOnRectangleIcon className="h-4 w-4" />
              {intl.formatMessage({
                id: 'admin.team.member.signOutEverywhere',
                defaultMessage: 'Sign out everywhere',
              })}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => setRemoveDialogOpen(true)}
            disabled={!canRemove}
            variant="destructive"
            className="gap-2"
          >
            <UserMinusIcon className="h-4 w-4" />
            {intl.formatMessage({
              id: 'admin.team.member.removeFromTeam',
              defaultMessage: 'Remove from team',
            })}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={pendingRole != null}
        onOpenChange={(open) => !open && setPendingRole(null)}
        title={intl.formatMessage(
          { id: 'admin.team.member.changeRoleTo', defaultMessage: 'Change role to {role}?' },
          { role: pendingRole?.label }
        )}
        description={
          pendingRole?.role === 'admin' ? (
            <>
              <strong>{memberName}</strong>{' '}
              {intl.formatMessage({
                id: 'admin.team.member.roleAdminBody',
                defaultMessage:
                  'will be able to manage team settings, members, and all workspace configurations.',
              })}
            </>
          ) : pendingRole?.roleId ? (
            <>
              <strong>{memberName}</strong>{' '}
              {intl.formatMessage(
                {
                  id: 'admin.team.member.roleCustomBody',
                  defaultMessage:
                    'will hold the "{role}" role and exactly the permissions it grants.',
                },
                { role: pendingRole.label }
              )}
            </>
          ) : (
            <>
              <strong>{memberName}</strong>{' '}
              {intl.formatMessage({
                id: 'admin.team.member.roleMemberBody',
                defaultMessage: 'will no longer be able to manage team settings or members.',
              })}
            </>
          )
        }
        confirmLabel={
          isLoading
            ? intl.formatMessage({ id: 'admin.team.member.updating', defaultMessage: 'Updating…' })
            : intl.formatMessage(
                { id: 'admin.team.member.changeTo', defaultMessage: 'Change to {role}' },
                { role: pendingRole?.label ?? '' }
              )
        }
        isPending={isLoading}
        onConfirm={handleRoleChange}
      />

      <ConfirmDialog
        open={removeDialogOpen}
        onOpenChange={setRemoveDialogOpen}
        title={intl.formatMessage({
          id: 'admin.team.member.removeTitle',
          defaultMessage: 'Remove team member?',
        })}
        description={
          <>
            <strong>{memberName}</strong>{' '}
            {intl.formatMessage({
              id: 'admin.team.member.removeBody',
              defaultMessage:
                'will be removed from the team and converted to a portal user. They will lose access to the admin dashboard but can still interact with the feedback portal.',
            })}
          </>
        }
        variant="destructive"
        confirmLabel={
          isLoading
            ? intl.formatMessage({ id: 'admin.team.member.removing', defaultMessage: 'Removing…' })
            : intl.formatMessage({
                id: 'admin.team.member.removeFromTeam',
                defaultMessage: 'Remove from team',
              })
        }
        isPending={isLoading}
        onConfirm={handleRemove}
      />

      <ConfirmDialog
        open={resetTfaDialogOpen}
        onOpenChange={setResetTfaDialogOpen}
        title={intl.formatMessage({
          id: 'admin.team.member.resetTfaTitle',
          defaultMessage: 'Reset two-factor authentication?',
        })}
        description={
          <>
            <strong>{memberName}</strong>
            {intl.formatMessage({
              id: 'admin.team.member.resetTfaBody',
              defaultMessage:
                "'s two-factor enrollment will be cleared and any trusted devices revoked. They'll be able to sign in with just their password until they re-enroll. Use this only when they've lost their authenticator and backup codes.",
            })}
          </>
        }
        variant="destructive"
        confirmLabel={
          isLoading
            ? intl.formatMessage({
                id: 'admin.team.member.resetting',
                defaultMessage: 'Resetting…',
              })
            : intl.formatMessage({
                id: 'admin.team.member.resetTwoFactor',
                defaultMessage: 'Reset two-factor',
              })
        }
        isPending={isLoading}
        onConfirm={handleResetTfa}
      />

      <ConfirmDialog
        open={forceSignOutDialogOpen}
        onOpenChange={setForceSignOutDialogOpen}
        title={intl.formatMessage({
          id: 'admin.team.member.signOutTitle',
          defaultMessage: 'Sign out everywhere?',
        })}
        description={
          <>
            {intl.formatMessage(
              {
                id: 'admin.team.member.signOutBody',
                defaultMessage:
                  "All active sessions for {name} will be revoked. They'll need to sign in again on every device. Use this when an account is compromised, a device is lost, or a team member is leaving.",
              },
              { name: memberName }
            )}
          </>
        }
        variant="destructive"
        confirmLabel={
          isLoading
            ? intl.formatMessage({
                id: 'admin.team.member.signingOut',
                defaultMessage: 'Signing out…',
              })
            : intl.formatMessage({
                id: 'admin.team.member.signOutEverywhere',
                defaultMessage: 'Sign out everywhere',
              })
        }
        isPending={isLoading}
        onConfirm={handleForceSignOut}
      />
    </>
  )
}
