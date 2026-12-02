import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Button, buttonVariants } from '@/components/ui/button'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { UpgradeModal } from '@/components/admin/upgrade'
import type { BrandAsset } from '@/lib/shared/theme/brand-import'
import type { IntlShape } from 'react-intl'
import { cn } from '@/lib/shared/utils'
import type { ImportedBrand } from './portal-draft'
import { conflictPartNames, type AssetCheck, type PortalEditor } from './use-portal-editor'

/**
 * The editor's four questions: leaving with unpublished changes, imported
 * brand assets to confirm before they go live, someone else's change to the
 * same settings, and a plan that lacks the Advanced CSS rules (any other plan
 * refusal opens the usual upgrade dialog).
 */
export function PortalEditorDialogs({
  editor,
  onPublishAssets,
}: {
  editor: PortalEditor
  /** Publish with `keep` confirmed and `drop` taken back out of the draft. */
  onPublishAssets: (keep: BrandAsset[], drop: BrandAsset[]) => void
}) {
  const { blocker, conflict, planRefusal, assetCheck } = editor
  const intl = useOptionalIntl()
  const count = editor.changes.length
  return (
    <>
      <AlertDialog
        open={blocker.status === 'blocked'}
        onOpenChange={(open) => {
          if (!open && blocker.status === 'blocked') blocker.reset()
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {intl.formatMessage({
                id: 'admin.settings.portalCustomise.leave.title',
                defaultMessage: 'Leave without publishing?',
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {count === 1
                ? intl.formatMessage({
                    id: 'admin.settings.portalCustomise.leave.oneChange',
                    defaultMessage: '1 change will be lost.',
                  })
                : intl.formatMessage(
                    {
                      id: 'admin.settings.portalCustomise.leave.changes',
                      defaultMessage: '{count} changes will be lost.',
                    },
                    { count }
                  )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              {intl.formatMessage({
                id: 'automation.agent.navigationUnsaved.cancel',
                defaultMessage: 'Keep editing',
              })}
            </AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: 'destructive' })}
              onClick={() => blocker.status === 'blocked' && blocker.proceed()}
            >
              {intl.formatMessage({
                id: 'admin.settings.portalCustomise.leave.discardAndLeave',
                defaultMessage: 'Discard and leave',
              })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={assetCheck !== null}
        onOpenChange={(open) => {
          if (!open) editor.dismissAssetCheck()
        }}
      >
        {/* Mounted per check, so what was left out last time starts kept again. */}
        {assetCheck ? (
          <BrandAssetsContent
            key={assetCheck.assets.join(' ')}
            check={assetCheck}
            onPublish={onPublishAssets}
          />
        ) : null}
      </AlertDialog>

      <AlertDialog
        open={conflict !== null}
        onOpenChange={(open) => {
          if (!open) editor.dismissConflict()
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {intl.formatMessage({
                id: 'admin.settings.portalCustomise.conflict.title',
                defaultMessage: 'Someone else changed these settings',
              })}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>
                  {intl.formatMessage({
                    id: 'admin.settings.portalCustomise.conflict.description',
                    defaultMessage: 'They published a change while you were editing:',
                  })}
                </p>
                <ul className="list-disc ps-5 text-foreground">
                  {conflictPartNames(conflict?.parts ?? []).map((name) => (
                    <li key={name}>{name}</li>
                  ))}
                </ul>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={editor.loadTheirs}>
              {intl.formatMessage({
                id: 'admin.settings.portalCustomise.conflict.loadTheirs',
                defaultMessage: 'Load theirs',
              })}
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => void editor.keepMine()}>
              {intl.formatMessage({
                id: 'admin.settings.portalCustomise.conflict.keepMine',
                defaultMessage: 'Keep mine',
              })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={planRefusal?.customCss === true}
        onOpenChange={(open) => {
          if (!open) editor.dismissPlanRefusal()
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {intl.formatMessage({
                id: 'admin.settings.portalCustomise.planRefusal.title',
                defaultMessage: 'Your own CSS rules need the Business plan',
              })}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>
                  {intl.formatMessage({
                    id: 'admin.settings.portalCustomise.planRefusal.feature',
                    defaultMessage:
                      'Custom CSS is a Business feature. Upgrade to Business to enable it.',
                  })}
                </p>
                <p>
                  {intl.formatMessage({
                    id: 'admin.settings.portalCustomise.planRefusal.restCanGoLive',
                    defaultMessage:
                      'Everything else can go live now. Your rules stay in Advanced CSS, marked not live.',
                  })}
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" asChild>
              <Link
                to="/admin/settings/billing"
                search={{ checkout: undefined, billing_error: undefined }}
              >
                {intl.formatMessage({
                  id: 'admin.settings.portalCustomise.planRefusal.seeBusinessPlan',
                  defaultMessage: 'See Business plan',
                })}
              </Link>
            </Button>
            <AlertDialogAction onClick={() => void editor.publishRest()}>
              {intl.formatMessage({
                id: 'admin.settings.portalCustomise.planRefusal.publishTheRest',
                defaultMessage: 'Publish the rest',
              })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {planRefusal && !planRefusal.customCss ? (
        <UpgradeModal
          open
          onOpenChange={(open) => {
            if (!open) editor.dismissPlanRefusal()
          }}
          description={planRefusal.description}
        />
      ) : null}
    </>
  )
}

/** What the confirmation calls each brand asset. */
function assetName(intl: IntlShape, asset: BrandAsset, brand: ImportedBrand): string {
  switch (asset) {
    case 'logo':
      return intl.formatMessage({
        id: 'admin.settings.security.identityProviders.signIn.logo',
        defaultMessage: 'Logo',
      })
    case 'icon':
      return intl.formatMessage({
        id: 'admin.settings.portalCustomise.asset.icon',
        defaultMessage: 'Icon',
      })
    case 'font':
      return brand.siteFont
        ? intl.formatMessage(
            {
              id: 'admin.settings.portalCustomise.asset.textFontNamed',
              defaultMessage: '{family}, text font',
            },
            { family: brand.siteFont.family }
          )
        : intl.formatMessage({
            id: 'admin.settings.portalCustomise.asset.textFont',
            defaultMessage: 'Text font',
          })
    case 'headingFont':
      return brand.siteHeadingFont
        ? intl.formatMessage(
            {
              id: 'admin.settings.portalCustomise.asset.headingsFontNamed',
              defaultMessage: '{family}, headings font',
            },
            { family: brand.siteHeadingFont.family }
          )
        : intl.formatMessage({
            id: 'admin.settings.portalCustomise.asset.headingsFont',
            defaultMessage: 'Headings font',
          })
  }
}

/** The asset's picture: the logo or icon as found, or a letter pair for a font. */
function AssetThumb({ asset, brand }: { asset: BrandAsset; brand: ImportedBrand }) {
  const intl = useOptionalIntl()
  const url = asset === 'logo' ? brand.logo?.url : asset === 'icon' ? brand.icon?.url : undefined
  return (
    <span
      aria-hidden="true"
      className="flex h-9 w-14 shrink-0 items-center justify-center rounded-md bg-muted/60"
    >
      {url ? (
        <img
          src={url}
          alt=""
          className={cn('object-contain', asset === 'logo' ? 'max-h-6 max-w-12' : 'size-6 rounded')}
        />
      ) : (
        <span className="text-sm font-medium text-foreground">
          {intl.formatMessage({
            id: 'admin.settings.portalCustomise.asset.fontSample',
            defaultMessage: 'Aa',
          })}
        </span>
      )}
    </span>
  )
}

/**
 * The question before imported brand assets go live: are they the brand's
 * own, or licensed to it? Each can be left out, which takes it back to what
 * the draft had before the import. Nothing is ticked for the person: the
 * confirm button is the confirmation.
 */
function BrandAssetsContent({
  check,
  onPublish,
}: {
  check: AssetCheck
  onPublish: (keep: BrandAsset[], drop: BrandAsset[]) => void
}) {
  const intl = useOptionalIntl()
  const [left, setLeft] = useState<BrandAsset[]>([])
  const keep = check.assets.filter((asset) => !left.includes(asset))
  return (
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>
          {intl.formatMessage({
            id: 'admin.settings.portalCustomise.brandAssets.title',
            defaultMessage: 'Can you use these?',
          })}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {intl.formatMessage(
            {
              id: 'admin.settings.portalCustomise.brandAssets.description',
              defaultMessage:
                'They came from {host}. Publish only what your brand owns or has a licence for.',
            },
            { host: check.brand.host }
          )}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {check.assets.map((asset) => {
          const out = left.includes(asset)
          const name = assetName(intl, asset, check.brand)
          return (
            <li key={asset} className="flex items-center gap-3 px-3 py-2">
              <span className={cn('contents', out && '[&>*]:opacity-40')}>
                <AssetThumb asset={asset} brand={check.brand} />
              </span>
              <span
                className={cn(
                  'min-w-0 flex-1 text-sm',
                  out ? 'text-muted-foreground line-through' : 'text-foreground'
                )}
              >
                {name}
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 shrink-0 px-2 text-xs text-muted-foreground"
                aria-label={
                  out
                    ? intl.formatMessage(
                        {
                          id: 'admin.settings.portalCustomise.brandAssets.putBack',
                          defaultMessage: 'Put back {name}',
                        },
                        { name }
                      )
                    : intl.formatMessage(
                        {
                          id: 'admin.settings.portalCustomise.brandAssets.leaveOut',
                          defaultMessage: 'Leave out {name}',
                        },
                        { name }
                      )
                }
                onClick={() =>
                  setLeft((all) => (out ? all.filter((a) => a !== asset) : [...all, asset]))
                }
              >
                {out
                  ? intl.formatMessage({
                      id: 'admin.settings.portalCustomise.brandAssets.putBackShort',
                      defaultMessage: 'Put back',
                    })
                  : intl.formatMessage({
                      id: 'admin.settings.portalCustomise.brandAssets.leaveOutShort',
                      defaultMessage: 'Leave out',
                    })}
              </Button>
            </li>
          )
        })}
      </ul>
      <AlertDialogFooter>
        <AlertDialogCancel>
          {intl.formatMessage({ id: 'common.cancel', defaultMessage: 'Cancel' })}
        </AlertDialogCancel>
        <AlertDialogAction onClick={() => onPublish(keep, left)}>
          {keep.length === 0
            ? intl.formatMessage({
                id: 'admin.settings.portalCustomise.brandAssets.publishWithout',
                defaultMessage: 'Publish without them',
              })
            : intl.formatMessage({
                id: 'admin.settings.portalCustomise.brandAssets.confirmAndPublish',
                defaultMessage: 'Confirm and publish',
              })}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  )
}
