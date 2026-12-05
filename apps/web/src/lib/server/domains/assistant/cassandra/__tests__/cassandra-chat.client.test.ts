/**
 * The Cassandra chat client, against a stand-in server.
 *
 * These tests exist because the SHAPE of the exchange was expensive to discover: the first attempt
 * used the wrong header entirely (an OAuth bearer for the MCP endpoint) and every call came back 401.
 * Pinning the contract here means a future change cannot quietly reintroduce that.
 *
 * No network: `fetchImpl` is injected, which is also why the client takes one.
 */
import { describe, expect, it, vi } from 'vitest'
import { askCassandra, cassandraProgress, CASSANDRA_CHAT_BASE_URL } from '../cassandra-chat.client'

/** Build a fetch that answers with one canned response and records what it was called with. */
function fakeFetch(response: { status?: number; body?: unknown; throwErr?: Error }): {
  fetchImpl: typeof fetch
  calls: { url: string; init: RequestInit }[]
} {
  const calls: { url: string; init: RequestInit }[] = []
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} })
    if (response.throwErr) throw response.throwErr
    const status = response.status ?? 200
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => response.body ?? {},
    } as Response
  }) as unknown as typeof fetch
  return { fetchImpl, calls }
}

const ANSWER = {
  reply: 'Андрей, сейчас торги на MOEX не идут.',
  tools_used: ['get_exchange_time'],
  trace_id: '6d64290c',
  model_info: { provider: 'openai', model: 'gpt-6-luna' },
}

describe('askCassandra', () => {
  it('sends the question to /api/v1/chat with the session as a BEARER token', async () => {
    const { fetchImpl, calls } = fakeFetch({ body: ANSWER })
    const result = await askCassandra({
      sessionToken: 'the-persons-session',
      question: 'Биржа работет?',
      fetchImpl,
    })

    expect(result.ok).toBe(true)
    expect(result.reply).toBe(ANSWER.reply)
    expect(result.toolsUsed).toEqual(['get_exchange_time'])
    expect(result.model).toBe('gpt-6-luna')
    expect(result.traceId).toBe('6d64290c')

    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe(`${CASSANDRA_CHAT_BASE_URL}/api/v1/chat`)
    const headers = calls[0]!.init.headers as Record<string, string>
    // THE header that matters - the mistake this test prevents.
    expect(headers.authorization).toBe('Bearer the-persons-session')
    // And NOT the header I wrongly used first.
    expect(headers).not.toHaveProperty('x-account-key')
  })

  it('sends exactly the body shape the server expects', async () => {
    const { fetchImpl, calls } = fakeFetch({ body: ANSWER })
    await askCassandra({ sessionToken: 's', question: '  Биржа работет?  ', fetchImpl })

    const sent = JSON.parse(String(calls[0]!.init.body)) as Record<string, unknown>
    expect(Object.keys(sent).sort()).toEqual([
      'images',
      'message',
      'message_id',
      'shown_cards',
      'turn_id',
    ])
    expect(sent.message).toBe('Биржа работет?') // trimmed
    expect(sent.message_id).toBe(sent.turn_id) // the server keys a turn on both
    expect(sent.shown_cards).toEqual([])
    expect(sent.images).toEqual([])
  })

  it('reports a rejected session as a distinct, non-secret reason', async () => {
    const { fetchImpl } = fakeFetch({ status: 401, body: { error: 'Unauthorized' } })
    const result = await askCassandra({ sessionToken: 'stale', question: 'баланс', fetchImpl })
    expect(result.ok).toBe(false)
    // A stale session must be distinguishable from a broken endpoint: the caller reconnects on one
    // and reports a fault on the other.
    expect(result.error).toBe('session_rejected')
  })

  it('never lets the token appear in its result', async () => {
    const secret = 'SUPER-SECRET-SESSION-TOKEN'
    for (const status of [200, 401, 500]) {
      const { fetchImpl } = fakeFetch({ status, body: { reply: 'ok', error: 'x' } })
      const result = await askCassandra({ sessionToken: secret, question: 'q', fetchImpl })
      expect(JSON.stringify(result)).not.toContain(secret)
    }
  })

  it('refuses an empty question rather than spending a turn on it', async () => {
    const { fetchImpl, calls } = fakeFetch({ body: ANSWER })
    const result = await askCassandra({ sessionToken: 's', question: '   ', fetchImpl })
    expect(result.ok).toBe(false)
    expect(result.error).toBe('empty_question')
    expect(calls).toHaveLength(0)
  })

  it('treats a reply-less 200 as a failure, so nothing empty is posted to a thread', async () => {
    const { fetchImpl } = fakeFetch({ body: { tools_used: ['get_balance'] } })
    const result = await askCassandra({ sessionToken: 's', question: 'баланс', fetchImpl })
    expect(result.ok).toBe(false)
    expect(result.error).toBe('empty_reply')
  })

  it('reports a timeout as such', async () => {
    const abort = new Error('aborted')
    abort.name = 'AbortError'
    const { fetchImpl } = fakeFetch({ throwErr: abort })
    const result = await askCassandra({ sessionToken: 's', question: 'q', fetchImpl })
    expect(result.ok).toBe(false)
    expect(result.error).toBe('timeout')
  })
})

describe('cassandraProgress', () => {
  it('reads the thinking channel', async () => {
    const { fetchImpl, calls } = fakeFetch({
      body: { active: true, current: 'думаю', done: ['сверяю время биржи'] },
    })
    const progress = await cassandraProgress({ sessionToken: 's', fetchImpl })
    expect(progress).toEqual({ active: true, current: 'думаю', done: ['сверяю время биржи'] })
    expect(calls[0]!.url).toBe(`${CASSANDRA_CHAT_BASE_URL}/api/v1/chat/progress`)
  })

  it('returns null instead of throwing - progress is decoration, not the answer', async () => {
    const { fetchImpl } = fakeFetch({ throwErr: new Error('offline') })
    await expect(cassandraProgress({ sessionToken: 's', fetchImpl })).resolves.toBeNull()
    const { fetchImpl: f2 } = fakeFetch({ status: 500 })
    await expect(cassandraProgress({ sessionToken: 's', fetchImpl: f2 })).resolves.toBeNull()
  })
})
