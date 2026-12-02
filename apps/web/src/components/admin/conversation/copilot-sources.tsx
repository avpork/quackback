/**
 * Copilot source metadata + rendering (split out of copilot-panel.tsx,
 * a pure move — see that file's header for the surface this belongs to):
 * the source-type table driving icons/labels for both the Answer-sources
 * filter popover (copilot-panel.tsx's `CopilotAskInput`) and the per-citation
 * hovercard row below, plus the citation list + row themselves.
 */
import type { MouseEvent as ReactMouseEvent } from 'react'
import {
  BookOpenIcon,
  ChatBubbleLeftRightIcon,
  DocumentTextIcon,
  LifebuoyIcon,
  LockClosedIcon,
  MapIcon,
  MegaphoneIcon,
} from '@heroicons/react/24/outline'
import { cn } from '@/lib/shared/utils'
import { CitationFreshness } from '@/components/shared/conversation/assistant-turn'
import { useCopyToClipboard } from '@/lib/client/hooks/use-copy-to-clipboard'
import type { CopilotCitation } from '@/lib/shared/assistant/copilot-contract'
import { useOptionalIntl } from '@/components/ui/use-optional-intl'

export type SourceType = CopilotCitation['type']

export interface SourceOption {
  type: SourceType
  /** Plural — the Answer-sources popover's filter row. */
  label: string
  labelId: string
  /** Singular — the per-citation source row's hovercard meta line. */
  rowLabel: string
  rowLabelId: string
  subtitle?: string
  subtitleId?: string
  icon: typeof BookOpenIcon
}

// Single source of truth for each source type's icon + labels: the popover
// filter list and the citation-row hovercard both read off this one table
// instead of keeping their own icon/label maps in sync by hand.
export const SOURCE_OPTIONS: SourceOption[] = [
  {
    type: 'article',
    label: 'Help center articles',
    labelId: 'admin.inbox.copilot.source.articles',
    rowLabel: 'Help center article',
    rowLabelId: 'admin.inbox.copilot.source.article',
    icon: BookOpenIcon,
  },
  {
    type: 'snippet',
    label: 'Snippets',
    labelId: 'admin.inbox.copilot.source.snippets',
    rowLabel: 'Snippet',
    rowLabelId: 'admin.inbox.copilot.source.snippet',
    icon: DocumentTextIcon,
  },
  {
    type: 'post',
    label: 'Roadmap posts',
    labelId: 'admin.inbox.copilot.source.roadmapPosts',
    rowLabel: 'Roadmap post',
    rowLabelId: 'admin.inbox.copilot.source.roadmapPost',
    icon: MapIcon,
  },
  {
    type: 'summary',
    label: 'Past conversations',
    labelId: 'admin.inbox.copilot.source.pastConversations',
    rowLabel: 'Past conversation',
    rowLabelId: 'admin.inbox.copilot.source.pastConversation',
    subtitle: "This customer's closed conversations",
    subtitleId: 'admin.inbox.copilot.source.pastConversationsHint',
    icon: ChatBubbleLeftRightIcon,
  },
  {
    type: 'ticket',
    label: 'Tickets',
    labelId: 'admin.inbox.copilot.source.tickets',
    rowLabel: 'Ticket',
    rowLabelId: 'admin.inbox.copilot.source.ticket',
    subtitle: 'Closed-ticket resolution summaries',
    subtitleId: 'admin.inbox.copilot.source.ticketsHint',
    icon: LifebuoyIcon,
  },
  {
    type: 'changelog',
    label: 'Changelog',
    labelId: 'admin.inbox.copilot.source.changelog',
    rowLabel: 'Changelog entry',
    rowLabelId: 'admin.inbox.copilot.source.changelogEntry',
    icon: MegaphoneIcon,
  },
]

const SOURCE_TYPE_META: Record<
  SourceType,
  { icon: typeof BookOpenIcon; label: string; labelId: string }
> = Object.fromEntries(
  SOURCE_OPTIONS.map((opt) => [
    opt.type,
    { icon: opt.icon, label: opt.rowLabel, labelId: opt.rowLabelId },
  ])
) as Record<SourceType, { icon: typeof BookOpenIcon; label: string; labelId: string }>

/**
 * The Answer-sources the Copilot picker offers — every citation source type.
 * This is a per-teammate NARROWING preference (persisted in localStorage): a
 * teammate turns a source off for their own questions. Which sources actually
 * exist is workspace config the runtime enforces (it intersects this narrowing
 * with the Copilot's enabled knowledge sources), so unchecking a source the
 * workspace already disabled is a harmless no-op and the picker never needs the
 * manage-gated assistant config to render correctly. (The `assistantKnowledge`
 * feature flag that used to hide these rows retired into the per-agent config.)
 */
export function visibleSourceOptions(): SourceOption[] {
  return SOURCE_OPTIONS
}

export function CopilotSourcesList({ citations }: { citations: CopilotCitation[] }) {
  const intl = useOptionalIntl()
  return (
    <div className="ps-1">
      <p className="mb-1 text-[11px] text-muted-foreground/70">
        {intl.formatMessage(
          {
            id: 'admin.inbox.copilot.relevantSources',
            defaultMessage:
              '{count, plural, one {# relevant source} other {# relevant sources}}',
          },
          { count: citations.length }
        )}
      </p>
      <div className="flex flex-col gap-0.5">
        {citations.map((c) => (
          <CopilotSourceRow key={c.id} citation={c} />
        ))}
      </div>
    </div>
  )
}

function CopilotSourceRow({ citation }: { citation: CopilotCitation }) {
  const intl = useOptionalIntl()
  const meta = SOURCE_TYPE_META[citation.type]
  const Icon = meta.icon
  const isInternal = citation.internal === true
  const hasUrl = !!citation.url
  const { copied, copy } = useCopyToClipboard(1500)

  const copyLink = (e: ReactMouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!citation.url) return
    void copy(citation.url)
  }

  const row = (
    <span className="group relative flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground">
      <Icon className={cn('h-3.5 w-3.5 shrink-0', isInternal && 'text-warning')} />
      <span className="truncate">{citation.title}</span>
      {isInternal && <LockClosedIcon className="h-3 w-3 shrink-0 text-warning" />}
      <span className="pointer-events-none absolute bottom-[calc(100%+6px)] left-0 z-30 w-60 -translate-y-1 rounded-xl border border-border bg-popover p-3 text-left opacity-0 shadow-xl transition-all group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
        <span className="mb-1 block text-[13px] font-semibold leading-snug text-foreground">
          {citation.title}
        </span>
        <span className="mb-1 block text-[11px] text-muted-foreground">
          {intl.formatMessage({ id: meta.labelId, defaultMessage: meta.label })}
          {isInternal
            ? intl.formatMessage({
                id: 'admin.inbox.copilot.source.internalSuffix',
                defaultMessage: ' · Internal',
              })
            : ''}
        </span>
        <CitationFreshness updatedAt={citation.updatedAt} className="mb-1" />
        {hasUrl ? (
          <span className="flex items-center justify-between gap-2">
            <span className="truncate text-[11px] text-muted-foreground">{citation.url}</span>
            <button
              type="button"
              onClick={copyLink}
              className="pointer-events-auto shrink-0 text-[11px] text-primary hover:underline"
            >
              {copied
                ? intl.formatMessage({
                    id: 'admin.inbox.copilot.copied',
                    defaultMessage: 'Copied',
                  })
                : intl.formatMessage({
                    id: 'admin.inbox.copilot.copyLink',
                    defaultMessage: 'Copy link',
                  })}
            </button>
          </span>
        ) : (
          <span className="text-[11px] text-warning">
            {intl.formatMessage({
              id: 'admin.inbox.copilot.internalNotLinkable',
              defaultMessage: 'Internal · not linkable',
            })}
          </span>
        )}
      </span>
    </span>
  )

  return hasUrl ? (
    <a href={citation.url} target="_blank" rel="noreferrer" className="no-underline">
      {row}
    </a>
  ) : (
    row
  )
}
