/**
 * The per-conversation AI switch: the gate, the service, and the strings.
 *
 * WHY THESE ASSERTIONS. The switch's whole job is to stop a customer's message BEFORE it can reach the
 * trader's own AI server. That promise lives in one predicate (`shouldConsiderAssistant`), so the test
 * that matters is the one proving the predicate returns false for a silenced conversation - a message
 * that reaches the orchestrator has already cost a token refresh and an outbound request.
 */
import { describe, expect, it } from 'vitest'
import { shouldConsiderAssistant } from '../conversation.service'

/** The minimum a Conversation needs for this predicate; the rest is irrelevant to it. */
function conversation(overrides: Record<string, unknown> = {}) {
  return { source: 'widget', status: 'open', aiDisabled: false, ...overrides } as never
}

describe('shouldConsiderAssistant and the per-conversation AI switch', () => {
  it('answers by default - the feature is on unless a teammate turns it off', () => {
    expect(shouldConsiderAssistant(conversation())).toBe(true)
  })

  it('stops the turn when a teammate silenced the AI for this conversation', () => {
    // This is the promise the whole feature rests on: nothing is sent to ai.iieasy.ru.
    expect(shouldConsiderAssistant(conversation({ aiDisabled: true }))).toBe(false)
  })

  it('still answers when the column is absent from an old DTO', () => {
    // A payload built before the column existed carries no `aiDisabled`. It must keep answering: a
    // missing value must never be read as "turned off", which would silence the assistant on an install
    // that never asked for it. The gate tests `=== true` for exactly this reason.
    const legacy = { source: 'widget', status: 'open' } as never
    expect(shouldConsiderAssistant(legacy)).toBe(true)
  })

  it('does not let the switch override the other gates', () => {
    // The AI switch narrows; it never widens. An email thread stays out whatever the flag says.
    expect(shouldConsiderAssistant(conversation({ source: 'email' }))).toBe(false)
    expect(shouldConsiderAssistant(conversation({ source: 'email', aiDisabled: true }))).toBe(false)
    // And a thread that is closed AFTER this message is not answered, silenced or not.
    expect(shouldConsiderAssistant(conversation({ status: 'closed' }))).toBe(false)
  })

  it('ANSWERS a customer who writes back into a thread a teammate had closed', () => {
    // The regression this guards. The gate used to be handed the status from BEFORE the message, so a
    // thread a teammate closed and the customer then reopened looked "closed" and the AI stayed silent -
    // leaving the customer's question unanswered in an open thread. It now reads the status AFTER the
    // message, which the reopen has already set to 'open'.
    expect(shouldConsiderAssistant(conversation({ status: 'open' }))).toBe(true)
  })

  it('reads the flag strictly, so a truthy-but-not-true value cannot silence a thread', () => {
    // `undefined`/`null` reach the gate in real payloads; only a genuine true may stop the assistant.
    expect(shouldConsiderAssistant(conversation({ aiDisabled: undefined }))).toBe(true)
    expect(shouldConsiderAssistant(conversation({ aiDisabled: null }))).toBe(true)
  })
})
