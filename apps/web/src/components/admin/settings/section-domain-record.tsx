/**
 * The CNAME a self-hosted section hostname needs, shown under its row on the
 * Custom domains card until it is verified. Its own module, loaded only when a
 * record is awaited.
 */
import { DnsRecordTable, type DnsRecordRow } from '@/components/shared/dns-record-table'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import { createIntl, type IntlShape } from 'react-intl'
import type { SectionDomain } from '@/lib/shared/section-domains'

/** Formats the default messages when a caller has no intl to hand (the tests). */
const fallbackIntl = createIntl({ locale: 'en', messages: {}, onError: () => {} })

/** What the last check found, from a self-hosted verify. */
export interface CheckResult {
  dnsResolved: boolean
  verified: boolean
}

/** The CNAME a self-hosted section hostname needs, with what its last check found. */
export function cnameRecord(
  entry: SectionDomain,
  target: string,
  check: CheckResult | undefined,
  intl: IntlShape = fallbackIntl
): DnsRecordRow {
  const record = {
    label: intl.formatMessage({
      id: 'automation.templates.cat.routing',
      defaultMessage: 'Routing',
    }),
    type: 'CNAME',
    name: entry.hostname,
    value: target,
  }
  if (!check) return { ...record, state: 'waiting' }
  if (check.verified) return { ...record, state: 'found' }
  if (!check.dnsResolved) return { ...record, state: 'waiting' }
  return {
    ...record,
    state: 'problem',
    problem: intl.formatMessage({
      id: 'admin.settings.domains.cnameNotReaching',
      defaultMessage:
        'This name resolves but does not reach this server yet. Check the CNAME and your proxy.',
    }),
  }
}

export default function SectionDomainRecord({
  entry,
  target,
  check,
}: {
  entry: SectionDomain
  target: string
  check?: CheckResult
}) {
  const intl = useOptionalIntl()
  return <DnsRecordTable records={[cnameRecord(entry, target, check, intl)]} />
}
