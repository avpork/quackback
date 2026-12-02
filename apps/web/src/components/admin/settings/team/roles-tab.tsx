import { useSuspenseQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { PERMISSIONS } from '@/lib/shared/permissions'
import { useHasPermission } from '@/lib/client/hooks/use-root-context'
import { settingsQueries } from '@/lib/client/queries/settings'
import { listRolesFn } from '@/lib/server/functions/roles'
import { SettingsCard } from '@/components/admin/settings/settings-card'
import { SettingsList, SettingsListRow } from '@/components/admin/settings/settings-list'
import { NewButton } from '@/components/shared/new-button'
import { cn } from '@/lib/shared/utils'
import { CUSTOM_ROLE_NOTICE } from './role-ui'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

type RolesPayload = Awaited<ReturnType<typeof listRolesFn>>
type RoleWithMeta = RolesPayload['roles'][number]

/**
 * Roles tab: a list over the roles table. Every row is a link to the role's
 * detail page: custom roles open the editor, presets (and any role for a
 * viewer without role.manage) open read-only. Creating and duplicating both
 * route to /roles/new. Write affordances gate on role.manage (render-only; the
 * server enforces).
 */
export function RolesTab() {
  const intl = useOptionalIntl()
  const { data } = useSuspenseQuery(settingsQueries.roles())
  const { roles, maxCustomRoles, customRolesLocked, planName } = data
  const canManage = useHasPermission(PERMISSIONS.ROLE_MANAGE)
  const navigate = useNavigate()

  const customCount = roles.filter((r) => !r.isSystem).length
  const capReached = maxCustomRoles != null && customCount >= maxCustomRoles

  return (
    <SettingsCard
      title={intl.formatMessage({ id: 'admin.team.roles.title', defaultMessage: 'Roles' })}
      description={intl.formatMessage({
        id: 'admin.team.roles.description',
        defaultMessage: 'Built-in roles are read-only. Duplicate one to customize it.',
      })}
      action={
        canManage ? (
          <NewButton
            noun="role"
            disabled={capReached}
            onClick={() => navigate({ to: '/admin/settings/members/roles/new' })}
          />
        ) : undefined
      }
      flush
    >
      {maxCustomRoles != null && (
        <div className="px-4 pt-4 sm:px-6">
          <div className={cn('rounded-lg border px-3.5 py-2.5 text-[13px]', CUSTOM_ROLE_NOTICE)}>
            <strong>
              {intl.formatMessage(
                {
                  id: 'admin.team.roles.customUsed',
                  defaultMessage: '{used} of {total}',
                },
                { used: customCount, total: maxCustomRoles }
              )}
            </strong>{' '}
            {intl.formatMessage(
              {
                id: 'admin.team.roles.customRolesUsed',
                defaultMessage: '{count, plural, one {# custom role} other {# custom roles}} used.',
              },
              { count: maxCustomRoles }
            )}
            {customRolesLocked
              ? planName
                ? intl.formatMessage(
                    {
                      id: 'admin.team.roles.lockedWithPlan',
                      defaultMessage:
                        ' Custom roles are locked on the {plan} plan. People on them keep their access.',
                    },
                    { plan: planName }
                  )
                : intl.formatMessage({
                    id: 'admin.team.roles.locked',
                    defaultMessage: ' Custom roles are locked. People on them keep their access.',
                  })
              : capReached &&
                intl.formatMessage({
                  id: 'admin.team.roles.limitReached',
                  defaultMessage: ' Your plan is at its custom-role limit.',
                })}
          </div>
        </div>
      )}

      <SettingsList>
        {roles.map((role) => (
          <RoleRow key={role.id} role={role} />
        ))}
      </SettingsList>
    </SettingsCard>
  )
}

function RoleRow({ role }: { role: RoleWithMeta }) {
  const intl = useOptionalIntl()
  const meta = [
    role.description?.trim() || null,
    intl.formatMessage(
      { id: 'admin.team.roles.permissionCount', defaultMessage: '{count} permissions' },
      { count: role.permissionKeys.length }
    ),
    !role.isSystem &&
      intl.formatMessage(
        {
          id: 'admin.team.roles.memberCount',
          defaultMessage: '{count, plural, one {# member} other {# members}}',
        },
        { count: role.memberCount }
      ),
    role.newPermissionKeys.length > 0 &&
      intl.formatMessage(
        { id: 'admin.team.roles.newCount', defaultMessage: '{count} new' },
        { count: role.newPermissionKeys.length }
      ),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <SettingsListRow
      to="/admin/settings/members/roles/$roleId"
      params={{ roleId: role.id }}
      title={role.name}
      meta={meta}
    />
  )
}
