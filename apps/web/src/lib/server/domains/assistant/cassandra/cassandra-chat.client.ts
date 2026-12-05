/**
 * The Cassandra chat client: ask a question, get an answer.
 *
 * REPLACES an earlier approach. I had assumed ai.iieasy.ru was only a toolbox of MCP tools and that a
 * language model had to live on Quackback's side, so I wired 116 tools and an OpenAI-compatible
 * endpoint into the assistant. That was wrong, and the owner corrected it: their server accepts a
 * question and returns an answer, and it runs its own model and tools to do it.
 *
 * Measured on the live server (see docs/CT-503-.../РАЗГАДКА-api-ai.iieasy.ru.md):
 *
 *   POST /api/v1/auth/login   {email, password}
 *     -> {"session_token": "...", "user": {...}, "accounts": [...]}
 *
 *   POST /api/v1/chat         Authorization: Bearer <session_token>
 *     {"message_id": "<uuid>", "turn_id": "<uuid>", "message": "<the question>",
 *      "shown_cards": [], "images": []}
 *     -> {"reply": "Андрей, сейчас торги на MOEX не идут...",
 *         "tools_used": ["get_exchange_time"],
 *         "model_info": {"provider": "openai", "model": "gpt-6-luna"},
 *         "trace_id": "6d64290c"}
 *
 *   GET /api/v1/chat/progress  Authorization: Bearer <session_token>
 *     -> {"active": true, "current": "думаю", "done": ["сверяю время биржи"], "elapsed": 3.0}
 *
 * The `Authorization: Bearer` header is what actually authenticates; `x-account-key` (which is just
 * the account NUMBER, e.g. `00002`) is used by the browser UI to pick which account to act for.
 *
 * SECRETS. A session token is a credential: it is never logged, never put in an error message, and
 * never returned to a client. Only the question text and the answer travel in the clear.
 */
import { logger } from '@/lib/server/logger'

const log = logger.child({ component: 'cassandra-chat' })

/** The owner's server. Kept in one place so a future move touches a single line. */
export const CASSANDRA_CHAT_BASE_URL = 'https://ai.iieasy.ru'

/**
 * How long to wait for an answer. Measured: 3.0 s for a simple status question, 16.1 s for one that
 * drives nine tools. A support-desk answer may legitimately take longer, so the ceiling is generous
 * while still bounded - a stuck turn must not hold a request open forever.
 */
export const CASSANDRA_CHAT_TIMEOUT_MS = 120_000

export interface CassandraChatResult {
  ok: boolean
  /** The answer, present only when `ok`. */
  reply?: string
  /** The tools the SERVER chose and ran; empty when it answered without any. */
  toolsUsed?: string[]
  /** Which model the server used, for diagnostics. Never shown to the trader. */
  model?: string
  traceId?: string
  /** A safe, non-secret reason when `ok` is false. */
  error?: string
}

interface RawChatResponse {
  reply?: string
  tools_used?: string[]
  trace_id?: string
  model_info?: { provider?: string; model?: string }
  error?: string
}

/**
 * Ask one question and wait for the answer.
 *
 * `sessionToken` is the person's own session, so the server answers about THEM - that is the whole
 * point of the per-person token. This function does not decide where the token comes from; it is
 * given a valid one.
 */
export async function askCassandra(input: {
  sessionToken: string
  question: string
  /** Injectable for tests; defaults to the live server. */
  baseUrl?: string
  fetchImpl?: typeof fetch
  signal?: AbortSignal
}): Promise<CassandraChatResult> {
  const baseUrl = input.baseUrl ?? CASSANDRA_CHAT_BASE_URL
  const doFetch = input.fetchImpl ?? fetch
  const question = input.question.trim()
  if (!question) return { ok: false, error: 'empty_question' }
  if (!input.sessionToken) return { ok: false, error: 'no_session' }

  // The server keys a turn on these two ids; a fresh pair per question keeps turns independent.
  const id = crypto.randomUUID()
  const body = {
    message_id: id,
    turn_id: id,
    message: question,
    shown_cards: [],
    images: [],
  }

  // Bound the wait. `AbortSignal.any` keeps a caller's own cancellation working alongside ours.
  const timer = new AbortController()
  const timeout = setTimeout(() => timer.abort(), CASSANDRA_CHAT_TIMEOUT_MS)
  const signal = input.signal ? AbortSignal.any([input.signal, timer.signal]) : timer.signal

  try {
    const response = await doFetch(`${baseUrl}/api/v1/chat`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: '*/*',
        origin: baseUrl,
        authorization: `Bearer ${input.sessionToken}`,
      },
      body: JSON.stringify(body),
      signal,
    })

    // The token is deliberately absent from every message this function can produce.
    if (!response.ok) {
      log.warn({ status: response.status }, 'cassandra chat refused the question')
      if (response.status === 401) return { ok: false, error: 'session_rejected' }
      if (response.status === 404) return { ok: false, error: 'endpoint_missing' }
      return { ok: false, error: `http_${response.status}` }
    }

    const data = (await response.json()) as RawChatResponse
    const reply = typeof data.reply === 'string' ? data.reply.trim() : ''
    if (!reply) {
      // The server ran but produced no text; the caller must not post an empty message.
      log.warn({ traceId: data.trace_id }, 'cassandra chat returned no reply text')
      return { ok: false, error: 'empty_reply' }
    }
    return {
      ok: true,
      reply,
      toolsUsed: Array.isArray(data.tools_used) ? data.tools_used : [],
      model: data.model_info?.model,
      traceId: data.trace_id,
    }
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError'
    log.warn({ err: aborted ? undefined : err, aborted }, 'cassandra chat call failed')
    return { ok: false, error: aborted ? 'timeout' : 'network' }
  } finally {
    clearTimeout(timeout)
  }
}

/**
 * What the server is doing right now, for a "thinking…" indicator in the thread.
 *
 * Measured shape: `{"active":true,"current":"думаю","done":["сверяю время биржи"],"elapsed":3.0}`.
 * Best-effort by design: a support thread that cannot show progress is still a working thread, so a
 * failure here is reported as `null` rather than raised.
 */
export async function cassandraProgress(input: {
  sessionToken: string
  baseUrl?: string
  fetchImpl?: typeof fetch
}): Promise<{ active: boolean; current: string | null; done: string[] } | null> {
  const baseUrl = input.baseUrl ?? CASSANDRA_CHAT_BASE_URL
  const doFetch = input.fetchImpl ?? fetch
  try {
    const response = await doFetch(`${baseUrl}/api/v1/chat/progress`, {
      headers: { accept: '*/*', authorization: `Bearer ${input.sessionToken}` },
    })
    if (!response.ok) return null
    const data = (await response.json()) as { active?: boolean; current?: string; done?: string[] }
    return {
      active: data.active === true,
      current: typeof data.current === 'string' ? data.current : null,
      done: Array.isArray(data.done) ? data.done : [],
    }
  } catch {
    return null
  }
}
