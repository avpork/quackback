import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { SettingRow, SettingRows } from '@/components/admin/settings/setting-row'
import { SettingsCard } from '@/components/admin/settings/settings-card'
import { wipeCloudWorkspaceFn } from '@/lib/server/functions/workspace-wipe'
import { errorText } from '@/lib/client/error-text'

/** How long Quackback Cloud keeps a deleted workspace restorable. Set by the control plane. */
const RESTORE_WINDOW_DAYS = 30

/** The irreversible workspace-wide action; absent when the deployment offers none. */
export function WorkspaceDangerCard({
  cloudEnabled,
  workspaceName,
}: {
  cloudEnabled: boolean
  /** Typed back to confirm. Without one, the word "delete" is typed instead. */
  workspaceName?: string
}) {
  const intl = useOptionalIntl()
  const [wipeOpen, setWipeOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [typed, setTyped] = useState('')

  if (!cloudEnabled) return null

  const expected = workspaceName?.trim() || 'delete'
  const confirmed = typed.trim() === expected

  async function wipe() {
    setBusy(true)
    setError(null)
    try {
      const result = await wipeCloudWorkspaceFn({ data: { confirm: 'wipe' } })
      window.location.assign(result.dashboardUrl)
    } catch (err) {
      setError(
        errorText(
          err,
          intl.formatMessage({
            id: 'admin.settings.workspace.deleteFailed',
            defaultMessage: 'Could not delete this workspace',
          })
        )
      )
      setBusy(false)
      setWipeOpen(false)
    }
  }

  function setOpen(open: boolean) {
    setWipeOpen(open)
    if (!open) setTyped('')
  }

  return (
    <SettingsCard
      variant="danger"
      title={intl.formatMessage({
        id: 'admin.settings.workspace.dangerZone',
        defaultMessage: 'Danger zone',
      })}
    >
      <SettingRows>
        <SettingRow
          label={intl.formatMessage({
            id: 'admin.settings.workspace.deleteWorkspace',
            defaultMessage: 'Delete workspace',
          })}
          description={intl.formatMessage(
            {
              id: 'admin.settings.workspace.deleteWorkspaceDescription',
              defaultMessage:
                "Takes this workspace offline. You can restore it from your Quackback dashboard for {days} days, then it's permanently deleted.",
            },
            { days: RESTORE_WINDOW_DAYS }
          )}
          control={
            <Button
              size="sm"
              variant="outline-destructive"
              disabled={busy}
              onClick={() => setOpen(true)}
            >
              {intl.formatMessage({
                id: 'admin.settings.workspace.deleteWorkspace',
                defaultMessage: 'Delete workspace',
              })}
            </Button>
          }
        />
      </SettingRows>
      {error ? <p className="mt-2 text-sm text-destructive">{error}</p> : null}
      <ConfirmDialog
        open={wipeOpen}
        onOpenChange={setOpen}
        title={intl.formatMessage({
          id: 'admin.settings.workspace.deleteWorkspaceTitle',
          defaultMessage: 'Delete workspace?',
        })}
        description={intl.formatMessage(
          {
            id: 'admin.settings.workspace.deleteWorkspaceConfirmDescription',
            defaultMessage:
              "It goes offline straight away for everyone, including your portal, widget and custom domain. You can restore it from your Quackback dashboard for {days} days. After that it's permanently deleted. A paid plan won't renew.",
          },
          { days: RESTORE_WINDOW_DAYS }
        )}
        variant="destructive"
        confirmLabel={
          busy
            ? intl.formatMessage({
                id: 'admin.team.roleEditor.deleting',
                defaultMessage: 'Deleting…',
              })
            : intl.formatMessage({
                id: 'admin.settings.workspace.deleteWorkspace',
                defaultMessage: 'Delete workspace',
              })
        }
        isPending={busy}
        confirmDisabled={!confirmed}
        onConfirm={wipe}
      >
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {intl.formatMessage({
              id: 'admin.settings.workspace.needCopyFirst',
              defaultMessage: 'Need a copy first?',
            })}{' '}
            <Link
              to="/admin/settings/imports"
              className="font-medium text-foreground underline decoration-foreground/30 underline-offset-2"
            >
              {intl.formatMessage({
                id: 'admin.settings.workspace.exportYourData',
                defaultMessage: 'Export your data',
              })}
            </Link>{' '}
            {intl.formatMessage({
              id: 'admin.settings.workspace.beforeYouDelete',
              defaultMessage: 'before you delete.',
            })}
          </p>
          <label className="block space-y-1.5 text-sm">
            <span>
              {intl.formatMessage({
                id: 'inbox.filter.type',
                defaultMessage: 'Type',
              })}{' '}
              <span className="font-semibold">{expected}</span>{' '}
              {intl.formatMessage({
                id: 'admin.settings.workspace.typeToConfirmSuffix',
                defaultMessage: 'to confirm',
              })}
            </span>
            <Input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              aria-label={intl.formatMessage(
                {
                  id: 'admin.settings.workspace.typeToConfirmAria',
                  defaultMessage: 'Type {expected} to confirm',
                },
                { expected }
              )}
            />
          </label>
        </div>
      </ConfirmDialog>
    </SettingsCard>
  )
}
