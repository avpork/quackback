/**
 * The records for one sending domain, shown under the first address that uses
 * it: what to publish while it is being set up or needs fixing, and what to
 * keep in place once it is live.
 *
 * While records are still wanted it also says how many were found and where
 * the domain's DNS is managed when its nameservers say, each in one line, and
 * copies the records for whoever manages the DNS.
 */
import { useState } from 'react'
import { formatDistanceToNow } from 'date-fns'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { DnsRecordTable } from '@/components/shared/dns-record-table'
import { Button } from '@/components/ui/button'
import { useCopyToClipboard } from '@/lib/client/hooks/use-copy-to-clipboard'
import type { SendingDomainDTO } from '@/lib/server/functions/channel-accounts'
import { SendingRecordTable } from './dns-record-table'
import {
  dnsHostGuide,
  instructionsText,
  lacksDmarc,
  lastCheckedAt,
  recordsFound,
  signingKeyFailing,
  signsWithUnlistedKey,
  SUGGESTED_DMARC,
  zoneOf,
  type DomainPhase,
} from './sending-domain-view'

export function DomainSetupPanel({
  domain,
  phase,
  onCheckAgain,
  checking = false,
  hideName = false,
}: {
  domain: SendingDomainDTO
  phase: DomainPhase
  onCheckAgain: () => void
  checking?: boolean
  /** On a page already titled with the domain: a verified panel does not name it again. */
  hideName?: boolean
}) {
  const intl = useOptionalIntl()
  // Was live once and is not now: the records were there, so this is a fix.
  const broken = phase === 'attention' && domain.verifiedAt !== null
  const checked = lastCheckedAt(domain)
  const checkedAgo = checked ? formatDistanceToNow(checked, { addSuffix: true }) : null
  const checkedTitle = checkedAgo
    ? intl.formatMessage(
        { id: 'admin.channels.lastChecked', defaultMessage: 'Last checked {ago}' },
        { ago: checkedAgo }
      )
    : undefined
  // Said in the line while records are wanted: it is what a press of Check now changes.
  const lastChecked = checkedAgo
    ? ` ${intl.formatMessage(
        { id: 'admin.channels.lastCheckedSentence', defaultMessage: 'Last checked {ago}.' },
        { ago: checkedAgo }
      )}`
    : ''
  const { found, total } = recordsFound(domain)
  const host = phase === 'live' ? null : dnsHostGuide(domain)

  return (
    <div
      data-slot="domain-setup-panel"
      className="space-y-3 border-t border-border/50 bg-muted/20 px-4 py-3 sm:px-6"
    >
      {!(hideName && phase === 'live') && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="text-sm font-medium">
            {phase === 'live'
              ? domain.domain
              : broken
                ? intl.formatMessage(
                    { id: 'admin.channels.fixDomain', defaultMessage: 'Fix {domain}' },
                    { domain: domain.domain }
                  )
                : intl.formatMessage(
                    { id: 'admin.channels.setUpDomain', defaultMessage: 'Set up {domain}' },
                    { domain: domain.domain }
                  )}
          </h3>
          {phase !== 'live' && total > 0 && (
            <p className="text-xs text-muted-foreground">
              {intl.formatMessage(
                {
                  id: 'admin.channels.recordsFound',
                  defaultMessage: '{found} of {total} records found',
                },
                { found, total }
              )}
            </p>
          )}
        </div>
      )}
      {host && (
        <p data-slot="dns-host" className="text-[13px] text-muted-foreground">
          {intl.formatMessage(
            { id: 'admin.channels.dnsIsAt', defaultMessage: 'Your DNS is at {host}.' },
            { host: host.name }
          )}
          {host.tip && host.tipId
            ? ` ${intl.formatMessage({ id: host.tipId, defaultMessage: host.tip })}`
            : ''}
          {host.url && (
            <>
              {' '}
              <a
                href={host.url}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-foreground underline-offset-4 hover:underline"
              >
                {intl.formatMessage(
                  { id: 'admin.channels.openHost', defaultMessage: 'Open {host}' },
                  { host: host.name }
                )}
              </a>
            </>
          )}
        </p>
      )}
      <SendingRecordTable domain={domain} phase={phase} />
      {signsWithUnlistedKey(domain) && (
        <p className="text-xs text-muted-foreground">
          {intl.formatMessage(
            {
              id: 'admin.channels.signsWithUnlistedKey',
              defaultMessage: 'Signing uses a key already set up for {domain}.',
            },
            { domain: domain.domain }
          )}
        </p>
      )}
      {signingKeyFailing(domain, phase) && (
        <p className="text-xs text-destructive">
          {intl.formatMessage(
            {
              id: 'admin.channels.signingKeyProblem',
              defaultMessage: "The signing key for {domain} isn't working.",
            },
            { domain: domain.domain }
          )}
        </p>
      )}
      {lacksDmarc(domain) && <DmarcAdvisory domain={domain} />}
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {/* While it is being set up, when it was last looked at is said in the
            line itself: it is what changes when someone presses Check now. The
            line wraps within its own space, so the actions stay side by side. */}
        <span
          className="mr-auto min-w-48 flex-1"
          title={phase === 'live' ? checkedTitle : undefined}
        >
          {phase === 'live'
            ? intl.formatMessage({
                id: 'admin.channels.keepRecords',
                defaultMessage: 'Keep these records in place.',
              })
            : phase === 'setting-up'
              ? `${intl.formatMessage({
                  id: 'admin.channels.checkAutomatically',
                  defaultMessage:
                    "We check automatically and will let you know when it's verified.",
                })}${lastChecked}`
              : broken
                ? `${intl.formatMessage({
                    id: 'admin.channels.recordsGone',
                    defaultMessage: "We can't find these records any more.",
                  })}${lastChecked}`
                : `${intl.formatMessage({
                    id: 'admin.channels.recordsNotFoundYet',
                    defaultMessage: "We haven't found these records yet.",
                  })}${lastChecked}`}
        </span>
        {phase !== 'live' && (
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={checking} onClick={onCheckAgain}>
              {intl.formatMessage({ id: 'admin.channels.checkNow', defaultMessage: 'Check now' })}
            </Button>
            <CopyInstructionsButton domain={domain} />
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * A domain with no DMARC record still verifies, so this is one line beside the
 * records, not among them, and the record itself is one press away.
 */
function DmarcAdvisory({ domain }: { domain: SendingDomainDTO }) {
  const intl = useOptionalIntl()
  const [shown, setShown] = useState(false)
  return (
    <div data-slot="dmarc-advisory" className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {intl.formatMessage(
          {
            id: 'admin.channels.noDmarcRecord',
            defaultMessage: 'No DMARC record on {zone}.',
          },
          { zone: zoneOf(domain) }
        )}{' '}
        {intl.formatMessage({
          id: 'admin.channels.dmarcAdvisory',
          defaultMessage:
            'Optional, but Gmail and Yahoo expect one from anyone sending in bulk.',
        })}{' '}
        <Button
          variant="link"
          size="sm"
          aria-expanded={shown}
          onClick={() => setShown((s) => !s)}
          className="h-auto p-0 text-xs font-medium text-foreground"
        >
          {shown
            ? intl.formatMessage({
                id: 'admin.channels.hideRecord',
                defaultMessage: 'Hide the record',
              })
            : intl.formatMessage({
                id: 'admin.channels.showRecord',
                defaultMessage: 'Show the record',
              })}
        </Button>
      </p>
      {shown && (
        <DnsRecordTable records={[{ label: 'DMARC', state: 'waiting', ...SUGGESTED_DMARC }]} />
      )}
    </div>
  )
}

/** Copies the records as plain text, for whoever manages the domain's DNS. */
function CopyInstructionsButton({ domain }: { domain: SendingDomainDTO }) {
  const intl = useOptionalIntl()
  const { copied, copy } = useCopyToClipboard()
  return (
    <Button size="sm" variant="outline" onClick={() => copy(instructionsText(domain))}>
      {copied
        ? intl.formatMessage({ id: 'admin.channels.copied', defaultMessage: 'Copied' })
        : intl.formatMessage({
            id: 'admin.channels.copyInstructions',
            defaultMessage: 'Copy instructions',
          })}
    </Button>
  )
}
