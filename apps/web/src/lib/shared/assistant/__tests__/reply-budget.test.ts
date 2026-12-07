/**
 * The AI reply budget's arithmetic, and the rule that a spent allowance silences the assistant.
 *
 * The arithmetic is shared by the server gate and the inbox UI, so these tests pin the properties both rely
 * on rather than restating an implementation: the remainder never goes negative, a limit an admin lowered
 * below what a thread spent reads as exhausted, and "absent" means the default rather than zero.
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_AI_REPLY_LIMIT,
  MAX_AI_REPLY_LIMIT,
  aiRepliesExhausted,
  aiRepliesRemaining,
  normalizeAiReplyLimit,
} from '@/lib/shared/assistant/reply-budget'

describe('normalizeAiReplyLimit', () => {
  it('keeps a whole number inside the allowed range', () => {
    expect(normalizeAiReplyLimit(0)).toBe(0)
    expect(normalizeAiReplyLimit(1)).toBe(1)
    expect(normalizeAiReplyLimit(3)).toBe(3)
    expect(normalizeAiReplyLimit(MAX_AI_REPLY_LIMIT)).toBe(MAX_AI_REPLY_LIMIT)
  })

  it('falls back to the default for absent or unusable input', () => {
    // A workspace that has never chosen a number, or a config written by an older
    // build, must get the owner's rule rather than zero (which would mean "never
    // answer" and would look like the feature is broken).
    for (const value of [undefined, null, '', 'abc', NaN, Infinity, {}, []]) {
      expect(normalizeAiReplyLimit(value)).toBe(DEFAULT_AI_REPLY_LIMIT)
    }
  })

  it('accepts a numeric string, so a form value does not need converting first', () => {
    expect(normalizeAiReplyLimit('5')).toBe(5)
    expect(normalizeAiReplyLimit('0')).toBe(0)
  })

  it('clamps above the ceiling, which is what stops an extra digit', () => {
    expect(normalizeAiReplyLimit(MAX_AI_REPLY_LIMIT + 1)).toBe(MAX_AI_REPLY_LIMIT)
    expect(normalizeAiReplyLimit(9999)).toBe(MAX_AI_REPLY_LIMIT)
  })

  it('floors a fraction and treats a negative as zero', () => {
    expect(normalizeAiReplyLimit(3.9)).toBe(3)
    expect(normalizeAiReplyLimit(-1)).toBe(0)
  })
})

describe('aiRepliesRemaining', () => {
  it('is the limit minus what the thread has used', () => {
    expect(aiRepliesRemaining({ used: 0, limit: 3 })).toBe(3)
    expect(aiRepliesRemaining({ used: 1, limit: 3 })).toBe(2)
    expect(aiRepliesRemaining({ used: 3, limit: 3 })).toBe(0)
  })

  it('never goes negative, so the UI cannot render "-1"', () => {
    // An admin can lower the limit below what a thread already spent. The product
    // must read that as exhausted, and a negative remainder would also make a
    // `<= 0` test read as "some left" if written the other way round.
    expect(aiRepliesRemaining({ used: 5, limit: 3 })).toBe(0)
    expect(aiRepliesRemaining({ used: 100, limit: 0 })).toBe(0)
  })

  it('uses the default limit when the workspace has not chosen one', () => {
    expect(aiRepliesRemaining({ used: 0, limit: undefined })).toBe(DEFAULT_AI_REPLY_LIMIT)
    expect(aiRepliesRemaining({ used: DEFAULT_AI_REPLY_LIMIT, limit: undefined })).toBe(0)
  })

  it('reports the full allowance for a thread that cannot be read', () => {
    // `used` null means "no such row"; the caller decides what that means, and the
    // arithmetic must not invent a spent allowance from it.
    expect(aiRepliesRemaining({ used: null, limit: 3 })).toBe(3)
    expect(aiRepliesRemaining({ used: undefined, limit: 3 })).toBe(3)
  })
})

describe('aiRepliesExhausted', () => {
  it('is true exactly when nothing is left', () => {
    expect(aiRepliesExhausted({ used: 2, limit: 3 })).toBe(false)
    expect(aiRepliesExhausted({ used: 3, limit: 3 })).toBe(true)
    expect(aiRepliesExhausted({ used: 4, limit: 3 })).toBe(true)
  })

  it('is true when the limit is zero, which means the assistant never answers', () => {
    expect(aiRepliesExhausted({ used: 0, limit: 0 })).toBe(true)
  })
})
