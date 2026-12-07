/**
 * How many answers the AI may give in one support thread.
 *
 * WHY A LIMIT EXISTS. The AI here is the trader's own server (ai.iieasy.ru): it answers a question and
 * returns an answer, and Quackback posts it. Left unbounded, a thread where the customer keeps writing would
 * be answered by that server forever, which is neither what a specialist wants when a question needs a
 * human, nor what the owner asked for. The rule is: the assistant answers a FIXED NUMBER of questions in a
 * thread, then stops and the thread belongs to the team.
 *
 * WHY THE COUNTER IS STORED AS "USED" AND THE NUMBER SHOWN IS "REMAINING". The stored number is what
 * happened (answers delivered, never decreasing); the number the product shows is what is left. Keeping the
 * raw count in the database means an admin who RAISES the limit immediately grants the extra answers in
 * threads that already used some - with a stored "remaining" the granted answers would be invisible.
 *
 * This module is shared by the server gate and the inbox UI, so the arithmetic that decides "may the
 * assistant answer" and the arithmetic that renders "AI messages left: 2" cannot drift apart.
 */

/** The default when a workspace has never chosen a number. Matches the owner's requirement. */
export const DEFAULT_AI_REPLY_LIMIT = 3

/**
 * The upper bound an admin may set. Not a product rule so much as a guard: the value multiplies a
 * third-party call per thread, so an accidental extra digit ("30" for "3") is refused rather than silently
 * letting a thread ask the trader's server thirty times.
 */
export const MAX_AI_REPLY_LIMIT = 20

/** A non-negative whole number from a form value, or null when there is no usable number. */
function wholeNumberOrNull(value: unknown): number | null {
  // An empty or whitespace-only string means "the field is blank", NOT zero:
  // `Number('')` is 0, so without this a cleared input would read as "the AI may
  // never answer" and silently disable the feature it is meant to configure.
  if (typeof value === 'string' && value.trim() === '') return null
  const parsed = typeof value === 'string' ? Number(value) : value
  if (typeof parsed !== 'number' || !Number.isFinite(parsed)) return null
  return Math.max(0, Math.floor(parsed))
}

/**
 * A configured limit: a whole number clamped to the allowed range, or the default
 * when the workspace has not chosen one (absent, blank, or unusable). A stored
 * limit and a limit typed into the settings form both go through here, so the two
 * cannot disagree about what an empty field means.
 */
export function normalizeAiReplyLimit(value: unknown): number {
  const whole = wholeNumberOrNull(value)
  if (whole === null) return DEFAULT_AI_REPLY_LIMIT
  return Math.min(whole, MAX_AI_REPLY_LIMIT)
}

/**
 * A stored answer count: a non-negative whole number, or zero when the row carries
 * no count.
 *
 * Separate from {@link normalizeAiReplyLimit} on purpose, because the two have
 * different meanings for an absent value: a MISSING LIMIT means "use the default
 * of three", while a MISSING COUNT means "nothing has been spent yet". Sharing one
 * fallback made a thread whose row could not be read report zero answers left.
 */
function normalizeUsedReplies(value: unknown): number {
  return wholeNumberOrNull(value) ?? 0
}

/**
 * Answers still available in a thread.
 *
 * Never negative: a thread whose limit an admin later LOWERED can hold a `used` above the new limit, and a
 * negative remainder would render as "-1" and could make a `<= 0` test read as "some left" if written the
 * other way round. Clamping to zero here is what keeps "exhausted" a single unambiguous value.
 */
export function aiRepliesRemaining(args: { used: unknown; limit: unknown }): number {
  const limit = normalizeAiReplyLimit(args.limit)
  return Math.max(0, limit - normalizeUsedReplies(args.used))
}

/** Whether the assistant has used every answer it is allowed in this thread. */
export function aiRepliesExhausted(args: { used: unknown; limit: unknown }): boolean {
  return aiRepliesRemaining(args) <= 0
}
