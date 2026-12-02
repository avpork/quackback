/**
 * A sending domain's records in the shared record table, with what our last
 * lookup found for each.
 *
 * Names are relative to the zone the domain sits in, since most DNS hosts
 * append it: the domain itself, or the parent that holds a subdomain.
 */
import {
  DnsRecordTable,
  type DnsRecordRow,
  type DnsRecordState,
} from '@/components/shared/dns-record-table'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import type { DnsRecordDTO, SendingDomainDTO } from '@/lib/server/functions/channel-accounts'
import {
  ownershipDeadlineLabel,
  provesOwnership,
  recordLabel,
  recordLabelId,
  recordName,
  recordTypeLabel,
  signingMode,
  zoneOf,
  type DomainPhase,
} from './sending-domain-view'

/** A record's state and, when it needs fixing, the one sentence that says how. */
export function recordStatus(
  record: DnsRecordDTO,
  ctx: { domain: string; phase: DomainPhase }
): { state: DnsRecordState; fix?: string } {
  const check = record.check
  if (!check) return { state: 'waiting' }
  switch (check.state) {
    case 'found':
      return { state: 'found' }
    case 'proxied':
      return {
        state: 'problem',
        fix: 'This name returns an address instead of pointing to the value above. Turn off any proxy for it.',
      }
    case 'mismatch':
      if (check.reason === 'truncated') {
        return {
          state: 'problem',
          fix: 'Your DNS host cut this value short. Paste it again, or use Copy as parts.',
        }
      }
      if (check.reason === 'quoted') {
        return {
          state: 'problem',
          fix: 'Your DNS host saved the quote marks as part of this value. Paste it again without them.',
        }
      }
      return {
        state: 'problem',
        fix:
          check.reason === 'doubled-name'
            ? `The domain looks like it was entered twice. Use just the part before .${ctx.domain}.`
            : check.seen
              ? `This name has a different value: ${check.seen}. Replace it with the value above.`
              : 'This name has a different value. Replace it with the value above.',
      }
    case 'missing':
      return ctx.phase === 'setting-up'
        ? { state: 'waiting' }
        : {
            state: 'problem',
            fix: "We couldn't find this record. Add it with the name and value above.",
          }
  }
}

/** The records a sending domain needs, in the shared record table. */
export function SendingRecordTable({
  domain,
  phase,
}: {
  domain: SendingDomainDTO
  phase: DomainPhase
}) {
  const intl = useOptionalIntl()
  return (
    <DnsRecordTable
      records={domain.dnsRecords.map((r): DnsRecordRow => {
        // The doubled-name fix names what the form appended, which is the zone.
        const status = recordStatus(r, { domain: zoneOf(domain), phase })
        // A live domain's missing ownership record says when it has to be back by.
        const deadline = provesOwnership(domain, r) ? ownershipDeadlineLabel(domain) : null
        if (deadline && status.state === 'problem') {
          status.fix = intl.formatMessage(
            {
              id: 'admin.channels.ownershipWarning',
              defaultMessage: 'Add this record back by {by} to keep sending from {domain}.',
            },
            { by: deadline, domain: domain.domain }
          )
        }
        const labelId = recordLabelId(r, signingMode(domain))
        return {
          label: labelId
            ? intl.formatMessage({ id: labelId, defaultMessage: recordLabel(r, signingMode(domain)) })
            : recordLabel(r, signingMode(domain)),
          type: recordTypeLabel(r),
          name: recordName(r, domain),
          value: r.value,
          state: status.state,
          problem: status.fix,
        }
      })}
    />
  )
}
