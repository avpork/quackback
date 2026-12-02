/**
 * Removing a sending address or a sending domain: what the confirmation says
 * and what it does, in one place for every page that offers it (Settings →
 * Email and a domain's own page).
 */
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'
import type { IntlShape } from 'react-intl'
import {
  useDeleteChannelAccount,
  useDeleteSendingDomain,
} from '@/lib/client/mutations/channel-accounts'
import type { EmailSendersDTO, SendingDomainDTO } from '@/lib/server/functions/channel-accounts'
import { SENDER_SURFACE_NAME_IDS, SENDER_SURFACE_NAMES, SENDER_SURFACES } from './send-from-card'
import type { SenderSurfaceKey } from './send-from-card'

export type SendingAddress = {
  id: string
  address: string | null
  senderName?: string | null
  config: Record<string, unknown>
  sendingDomainId?: string | null
  sendingDomain: { domain: string; status: string } | null
  createdAt?: string
  /** Whether email can leave from it right now (the send guard's answer). */
  sendable: boolean
}

/** "Feedback board and Changelog", "Support, Feedback board and Changelog". */
const listOf = (items: string[]): string =>
  items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

/**
 * The kinds of email that override to an address, named as the catalog has them.
 * `listOf` joins them with the English conjunction, so the sentence around it
 * reads naturally in English; a translated page formats the whole sentence.
 */
function surfaceNames(intl: IntlShape, surfaces: SenderSurfaceKey[]): string {
  return listOf(
    surfaces.map((s) =>
      intl.formatMessage({
        id: SENDER_SURFACE_NAME_IDS[s],
        defaultMessage: SENDER_SURFACE_NAMES[s],
      })
    )
  )
}

/**
 * `removalNote` worded through the catalog, for a page that renders it inside
 * an `<IntlProvider>`. The plain `removalNote` stays for callers that word it
 * themselves.
 */
export function removalNoteMessage(
  intl: IntlShape,
  id: string,
  senders: EmailSendersDTO,
  platformFrom: string | null,
  platformName: string
): string | null {
  if (senders.default?.mode === 'address' && senders.default.id === id) {
    return intl.formatMessage(
      {
        id: 'admin.channels.removalDefaultNote',
        defaultMessage: "It's your default address, so email will come from {fallback} instead.",
      },
      {
        fallback:
          platformFrom ??
          intl.formatMessage(
            {
              id: 'admin.channels.thePlatformName',
              defaultMessage: 'the {name}',
            },
            { name: platformName.toLowerCase() }
          ),
      }
    )
  }
  const using = SENDER_SURFACES.filter((s) => {
    const choice = senders[s]
    return (
      (choice?.mode === 'address' && choice.id === id) ||
      (choice?.mode === 'inbox' && choice.fallbackId === id)
    )
  })
  if (using.length === 0) return null
  const names = surfaceNames(intl, using)
  return intl.formatMessage(
    {
      id: 'admin.channels.removalFallbackNote',
      defaultMessage: '{kinds} email will come from your default address instead.',
    },
    { kinds: names }
  )
}

/**
 * The domain row an address sends through: the one it is linked to, else the
 * one whose zone it is in (addresses added before linking carry no id).
 */
export function domainOf(
  a: Pick<SendingAddress, 'address' | 'sendingDomainId'>,
  domains: SendingDomainDTO[]
): SendingDomainDTO | null {
  if (a.sendingDomainId) {
    const linked = domains.find((d) => d.id === a.sendingDomainId)
    if (linked) return linked
  }
  const at = a.address?.split('@')[1]?.toLowerCase()
  if (!at) return null
  return domains.find((d) => at === d.domain || at.endsWith(`.${d.domain}`)) ?? null
}

/**
 * What removing an address does to the email that sends from it, in one
 * sentence: the kinds that override to it fall back to the default, and when
 * it is the default, everything it sends falls to the platform address.
 * Support counts as using the address behind its inbox.
 */
export function removalNote(
  id: string,
  senders: EmailSendersDTO,
  platformFrom: string | null,
  platformName: string
): string | null {
  if (senders.default?.mode === 'address' && senders.default.id === id) {
    return `It's your default address, so email will come from ${platformFrom ?? `the ${platformName.toLowerCase()}`} instead.`
  }
  const using = SENDER_SURFACES.filter((s) => {
    const choice = senders[s]
    return (
      (choice?.mode === 'address' && choice.id === id) ||
      (choice?.mode === 'inbox' && choice.fallbackId === id)
    )
  })
  if (using.length === 0) return null
  return `${listOf(using.map((s) => SENDER_SURFACE_NAMES[s]))} email will come from your default address instead.`
}

export interface AddressRemoval {
  id: string
  address: string
  /** The domain that goes with it, when this is the last address on it. */
  alsoDomain: string | null
  note: string | null
}

export interface DomainRemoval {
  id: string
  domain: string
}

interface RemovalDialogProps<T> {
  /** What is being removed; null keeps the dialog closed. */
  target: T | null
  onClose: () => void
  /** Called as the removal starts, to clear an earlier error. */
  onStart?: () => void
  /** Makes the handler for a failure, given the line to fall back to. */
  onError: (fallback: string) => (error: unknown) => void
  /** Called once everything the dialog removes has been tried. */
  onRemoved?: () => void
}

/** Confirms and removes one sending address, and its domain when it was the last on it. */
export function RemoveAddressDialog({
  target,
  onClose,
  onStart,
  onError,
  onRemoved,
}: RemovalDialogProps<AddressRemoval>) {
  const intl = useOptionalIntl()
  const del = useDeleteChannelAccount()
  const removeDomain = useDeleteSendingDomain()
  return (
    <ConfirmDialog
      open={target !== null}
      onOpenChange={(open) => !open && onClose()}
      title={
        target?.address
          ? intl.formatMessage(
              { id: 'admin.channels.removeAddressTitle', defaultMessage: 'Remove {address}?' },
              { address: target.address }
            )
          : intl.formatMessage({
              id: 'admin.channels.removeAddressTitleBare',
              defaultMessage: 'Remove address?',
            })
      }
      description={[
        target?.note ??
          intl.formatMessage({
            id: 'admin.channels.removeAddressNote',
            defaultMessage: 'Email can no longer be sent from this address.',
          }),
        target?.alsoDomain
          ? intl.formatMessage(
              {
                id: 'admin.channels.removeAddressAlsoDomain',
                defaultMessage: '{domain} stops sending email too.',
              },
              { domain: target.alsoDomain }
            )
          : null,
      ]
        .filter(Boolean)
        .join(' ')}
      confirmLabel={intl.formatMessage({
        id: 'admin.channels.removeAddressConfirm',
        defaultMessage: 'Remove address',
      })}
      variant="destructive"
      isPending={del.isPending}
      onConfirm={() => {
        if (target) {
          const { id, alsoDomain } = target
          onStart?.()
          del.mutate(id, {
            // Only the domain the dialog named, and only when the server
            // agrees no address uses it any more.
            onSuccess: ({ lastOnDomain }) => {
              if (alsoDomain && lastOnDomain?.domain === alsoDomain) {
                removeDomain.mutate(lastOnDomain.id, {
                  onError: onError("Couldn't remove the domain."),
                  onSettled: onRemoved,
                })
              } else {
                onRemoved?.()
              }
            },
            onError: onError("Couldn't remove the address."),
          })
        }
        onClose()
      }}
    />
  )
}

/**
 * Confirms and removes a sending domain no address uses. Worded as what
 * stops, since the domain may have other uses this does not touch.
 */
export function RemoveDomainDialog({
  target,
  onClose,
  onStart,
  onError,
  onRemoved,
}: RemovalDialogProps<DomainRemoval>) {
  const intl = useOptionalIntl()
  const removeDomain = useDeleteSendingDomain()
  return (
    <ConfirmDialog
      open={target !== null}
      onOpenChange={(open) => !open && onClose()}
      title={
        target
          ? intl.formatMessage(
              {
                id: 'admin.channels.stopSendingFromTitle',
                defaultMessage: 'Stop sending email from {domain}?',
              },
              { domain: target.domain }
            )
          : intl.formatMessage({
              id: 'admin.channels.stopSendingTitle',
              defaultMessage: 'Stop sending email?',
            })
      }
      description={intl.formatMessage({
        id: 'admin.channels.stopSendingDescription',
        defaultMessage: 'Its email DNS records can be deleted afterwards.',
      })}
      confirmLabel={intl.formatMessage({
        id: 'admin.channels.stopSendingConfirm',
        defaultMessage: 'Stop sending email',
      })}
      variant="destructive"
      isPending={removeDomain.isPending}
      onConfirm={() => {
        if (target) {
          onStart?.()
          removeDomain.mutate(target.id, {
            onError: onError("Couldn't remove the domain."),
            onSuccess: onRemoved,
          })
        }
        onClose()
      }}
    />
  )
}
