-- @contract: additive
-- CT-503: a teammate can turn the AI answerer OFF for one support conversation.
--
-- WHY THIS COLUMN EXISTS. The assistant answers a trader's question by sending it to their own server
-- (ai.iieasy.ru), which runs its own model and tools. That is right by default, but a specialist may
-- need a thread to stay inside Quackback: while they investigate by hand, or when the customer's question
-- must not leave the workspace. The switch is PER CONVERSATION, as the owner specified - turning it off
-- in one thread must not silence the assistant everywhere.
--
-- WHY `false` IS THE DEFAULT, despite the feature being "on by default". The column records whether the
-- assistant is SUPPRESSED, not whether it is enabled. A suppression flag defaults to false = "not
-- suppressed" = answering normally, so every existing row and every new conversation keeps working
-- without a backfill. The opposite polarity would have needed `default true` plus a backfill of 112+
-- rows, and would have silently turned the assistant off wherever a row was written by an older build.
--
-- Plain boolean, mirroring `translation_enabled` - the same per-conversation UI toggle the inbox already
-- stores on this row rather than in a jsonb blob.
ALTER TABLE "conversations"
  ADD COLUMN IF NOT EXISTS "ai_disabled" boolean NOT NULL DEFAULT false;
