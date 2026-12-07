// @vitest-environment happy-dom
/**
 * The per-conversation AI switch in the thread header.
 *
 * WHAT THESE ASSERT. The button exists for a conversation and not for a ticket, it shows the ACTION that
 * matches the current state, it reports the state to assistive technology, and it flips the server value
 * the right way round. That last one is the whole risk of a switch: an inverted flag would show "on"
 * while the assistant is silenced, and a specialist would believe the opposite of the truth.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { IntlProvider } from 'react-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const setConversationAiDisabledFn = vi.hoisted(() =>
  vi.fn(async () => ({ ok: true, conversation: {} }))
)
vi.mock('@/lib/server/functions/conversation', () => ({ setConversationAiDisabledFn }))

import { ConversationAiSwitch } from '../conversation-ai-switch'

const CONVERSATION_ID = 'conversation_1' as never

function renderSwitch(props: {
  aiDisabled: boolean
  aiRepliesRemaining?: number | null
  onChanged?: () => void
}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <IntlProvider locale="en-US" messages={{}}>
        <ConversationAiSwitch
          conversationId={CONVERSATION_ID}
          aiDisabled={props.aiDisabled}
          aiRepliesRemaining={props.aiRepliesRemaining}
          onChanged={props.onChanged}
        />
      </IntlProvider>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ConversationAiSwitch', () => {
  it('offers to turn AI OFF while it is answering', () => {
    renderSwitch({ aiDisabled: false })
    const button = screen.getByRole('button', { name: /Turn off AI/i })
    // aria-pressed reports the ASSISTANT's state, not the flag's: pressed = answering.
    expect(button).toHaveAttribute('aria-pressed', 'true')
  })

  it('offers to turn AI back ON once it is silenced', () => {
    renderSwitch({ aiDisabled: true })
    const button = screen.getByRole('button', { name: /Turn on AI/i })
    expect(button).toHaveAttribute('aria-pressed', 'false')
  })

  it('sends aiDisabled=true when the assistant is being silenced', async () => {
    renderSwitch({ aiDisabled: false })
    fireEvent.click(screen.getByRole('button', { name: /Turn off AI/i }))

    // The wire value must be the COLUMN's meaning. Inverting here would silence a
    // thread the specialist asked to keep answering.
    await waitFor(() =>
      expect(setConversationAiDisabledFn).toHaveBeenCalledWith({
        data: { conversationId: CONVERSATION_ID, aiDisabled: true },
      })
    )
  })

  it('sends aiDisabled=false when the assistant is being restored', async () => {
    renderSwitch({ aiDisabled: true })
    fireEvent.click(screen.getByRole('button', { name: /Turn on AI/i }))
    await waitFor(() =>
      expect(setConversationAiDisabledFn).toHaveBeenCalledWith({
        data: { conversationId: CONVERSATION_ID, aiDisabled: false },
      })
    )
  })

  it('re-reads the conversation so the button shows what the server stored', async () => {
    const onChanged = vi.fn()
    renderSwitch({ aiDisabled: false, onChanged })
    fireEvent.click(screen.getByRole('button', { name: /Turn off AI/i }))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
  })

  it('explains the consequence in the tooltip, in both states', () => {
    // The colour is never the only signal: a specialist who cannot distinguish the
    // gradients still reads what the button does and what happens as a result.
    const { unmount } = renderSwitch({ aiDisabled: false })
    expect(screen.getByRole('button')).toHaveAttribute(
      'title',
      expect.stringMatching(/Turn it off to keep messages in Quackback/i)
    )
    unmount()

    renderSwitch({ aiDisabled: true })
    expect(screen.getByRole('button')).toHaveAttribute(
      'title',
      expect.stringMatching(/stay in Quackback/i)
    )
  })
})

describe('ConversationAiSwitch and the reply budget', () => {
  it('keeps offering to turn AI off while answers remain', () => {
    renderSwitch({ aiDisabled: false, aiRepliesRemaining: 2 })
    expect(screen.getByRole('button', { name: /Turn off AI/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  it('flips to "Turn on AI" once the allowance is spent, though the switch is off', () => {
    // The bug this prevents: a spent budget with the stored flag still false would
    // leave the button reading "Turn off AI" on a thread that can no longer answer.
    renderSwitch({ aiDisabled: false, aiRepliesRemaining: 0 })
    const button = screen.getByRole('button', { name: /Turn on AI/i })
    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(button).toHaveAttribute(
      'title',
      expect.stringMatching(/used its answers for this conversation/i)
    )
  })

  it('turning it on from an exhausted budget asks the server to enable, which renews it', async () => {
    renderSwitch({ aiDisabled: false, aiRepliesRemaining: 0 })
    fireEvent.click(screen.getByRole('button', { name: /Turn on AI/i }))
    await waitFor(() =>
      expect(setConversationAiDisabledFn).toHaveBeenCalledWith({
        data: { conversationId: CONVERSATION_ID, aiDisabled: false },
      })
    )
  })

  it('shows the allowance to assistive tech, and omits it when unknown', () => {
    const { unmount } = renderSwitch({ aiDisabled: false, aiRepliesRemaining: 1 })
    expect(screen.getByRole('button')).toHaveAttribute('data-ai-replies-remaining', '1')
    unmount()

    // `null` means "not known", which must not render as zero.
    renderSwitch({ aiDisabled: false, aiRepliesRemaining: null })
    expect(screen.getByRole('button')).not.toHaveAttribute('data-ai-replies-remaining')
  })
})
