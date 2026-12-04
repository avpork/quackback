-- @contract: additive
-- CT-503: a file may belong to a SUGGESTION (post), not only to a conversation message.
--
-- WHY: the suggestion form's attach control could accept images and videos but not a PDF,
-- because there was nowhere to record that a file belongs to a post: `files` had
-- `message_id` and nothing else. A file with no link is treated as unsent and swept by the
-- retention job, so a PDF that WAS attached to a suggestion would have disappeared.
--
-- THE COLUMN IS NULLABLE AND THAT IS LOAD-BEARING. Existing rows carry `message_id` and must
-- keep working; rows written for a post carry `post_id` instead. The two are independent,
-- not exclusive: nothing in the schema forbids a row from naming both, and the code never
-- needs one to be null when the other is set. A NOT NULL column here would break every
-- conversation attachment already stored.
--
-- ON DELETE set null, matching `message_id`: deleting a post must not delete the file row or
-- its object, because retention decides that on its own schedule, and a hard cascade over
-- stored objects is the kind of surprise that loses data it cannot restore.
--
-- ADD COLUMN IF NOT EXISTS with the constraint named inline, following 0302: a bare
-- ADD CONSTRAINT errors on a second run, and migrations must be replay-safe.
ALTER TABLE "files" ADD COLUMN IF NOT EXISTS "post_id" uuid CONSTRAINT "files_post_id_posts_id_fk" REFERENCES "posts"("id") ON DELETE set null;
--> statement-breakpoint
-- The lookup the retention job and any "files of this post" read performs. Without it the
-- orphan sweep sequentially scans `files` on every run.
CREATE INDEX IF NOT EXISTS "files_post_id_idx" ON "files" ("post_id");
--> statement-breakpoint
-- The orphan phase asks for rows that HAVE an attachment timestamp but name neither a
-- message nor a post. This partial index keeps that probe cheap as the table grows, the way
-- `files_unattached_created_at_idx` already does for the unsent phase.
CREATE INDEX IF NOT EXISTS "files_orphan_created_at_idx" ON "files" ("created_at")
  WHERE "post_id" IS NULL AND "message_id" IS NULL AND "deleted_at" IS NULL;
