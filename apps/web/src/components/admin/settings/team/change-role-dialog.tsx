import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { FormError } from '@/components/shared/form-error'
import { usersKeys } from '@/lib/client/hooks/use-users-queries'
import { changeTeamRoleFn } from '@/lib/server/functions/team-people'
import type { ChangeRoleRefusalCode } from '@/lib/shared/team-people'
import { withArticle, type RoleChoice } from '@/components/admin/settings/team/add-people'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import type { IntlShape } from 'react-intl'
import {
  RoleNotes,
  RoleSelect,
  roleValueOf,
  useRoleChoice,
} from '@/components/admin/settings/team/role-select'

export interface ChangeRoleDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  principalId: string
  personName: string
  /** The role the person holds now. */
  current: RoleChoice
  canGrantAdmin: boolean
  onChanged?: (role: RoleChoice) => void
}

/** Why a change was refused, in plain words. GRANT_CEILING shows by the field instead. */
function refusalCopy(intl: IntlShape, code: ChangeRoleRefusalCode, personName: string): string {
  switch (code) {
    case 'LAST_ADMIN':
      return intl.formatMessage(
        {
          id: 'admin.team.changeRole.refused.lastAdmin',
          defaultMessage: '{personName} is the last admin. Make someone else an admin first.',
        },
        { personName }
      )
    case 'CANNOT_MODIFY_SELF':
      return intl.formatMessage({
        id: 'admin.team.changeRole.refused.self',
        defaultMessage: "You can't change your own role.",
      })
    case 'SEAT_LIMIT':
      return intl.formatMessage({
        id: 'admin.team.changeRole.refused.seatLimit',
        defaultMessage: 'The plan has no seats left for this role.',
      })
    case 'NOT_ELIGIBLE':
      return intl.formatMessage(
        {
          id: 'admin.team.changeRole.refused.notEligible',
          defaultMessage: "{personName} can't hold a team role.",
        },
        { personName }
      )
    case 'NOT_FOUND':
      return intl.formatMessage(
        {
          id: 'admin.team.changeRole.refused.notFound',
          defaultMessage: '{personName} is no longer on the team.',
        },
        { personName }
      )
    default:
      return intl.formatMessage({
        id: 'admin.team.changeRole.refused.failed',
        defaultMessage: "Couldn't change the role. Try again.",
      })
  }
}

/** Change a teammate's role from outside the Members table. */
export function ChangeRoleDialog({ open, onOpenChange, ...rest }: ChangeRoleDialogProps) {
  const intl = useOptionalIntl()
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setSession((s) => s + 1)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {intl.formatMessage(
              {
                id: 'admin.team.changeRole.title',
                defaultMessage: "Change {personName}'s role",
              },
              { personName: rest.personName }
            )}
          </DialogTitle>
        </DialogHeader>
        <ChangeRoleForm key={session} onClose={() => onOpenChange(false)} {...rest} />
      </DialogContent>
    </Dialog>
  )
}

function ChangeRoleForm({
  principalId,
  personName,
  current,
  canGrantAdmin,
  onChanged,
  onClose,
}: Omit<ChangeRoleDialogProps, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const queryClient = useQueryClient()
  const intl = useOptionalIntl()
  const initial = roleValueOf(current)
  const [value, setValue] = useState(initial)
  const role = useRoleChoice(intl, value, current)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<{ refusedGrant: boolean; message: string } | null>(null)
  const refused = error?.refusedGrant ?? false

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const result = await changeTeamRoleFn({
        data: {
          principalId,
          role: role.role,
          ...(role.roleId ? { roleId: role.roleId } : {}),
        },
      })
      if (!result.ok) {
        setError({
          refusedGrant: result.code === 'GRANT_CEILING',
          message: refusalCopy(intl, result.code, personName),
        })
        return
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['settings', 'team'] }),
        queryClient.invalidateQueries({ queryKey: ['settings', 'roles'] }),
        queryClient.invalidateQueries({ queryKey: usersKeys.all }),
      ])
      onChanged?.(role)
      toast.success(
        intl.formatMessage(
          {
            id: 'admin.team.changeRole.changed',
            defaultMessage: '{personName} is now {role}.',
          },
          { personName, role: withArticle(role.label) }
        )
      )
      onClose()
    } catch {
      // Never raw server text: a failed call reads the same whatever went wrong.
      setError({
        refusedGrant: false,
        message: intl.formatMessage({
          id: 'admin.team.changeRole.failed',
          defaultMessage: "Couldn't change the role. Try again.",
        }),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      {error && !refused && <FormError message={error.message} />}
      <div className="space-y-1.5">
        <Label htmlFor="change-role-select">
          {intl.formatMessage({ id: 'admin.team.changeRole.role', defaultMessage: 'Role' })}
        </Label>
        <RoleSelect
          id="change-role-select"
          value={value}
          onValueChange={(v) => {
            setValue(v)
            if (refused) setError(null)
          }}
          canGrantAdmin={canGrantAdmin}
          invalid={refused}
          held={current}
        />
        <RoleNotes role={role} refused={refused} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {intl.formatMessage({ id: 'common.cancel', defaultMessage: 'Cancel' })}
        </Button>
        <Button type="submit" disabled={saving || value === initial}>
          {saving
            ? intl.formatMessage({
                id: 'admin.team.changeRole.saving',
                defaultMessage: 'Saving…',
              })
            : intl.formatMessage({
                id: 'admin.team.changeRole.confirm',
                defaultMessage: 'Change role',
              })}
        </Button>
      </DialogFooter>
    </form>
  )
}
