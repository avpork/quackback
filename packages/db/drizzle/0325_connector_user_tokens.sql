-- @contract: additive
-- CT-503 follow-up: an MCP connector may be authorized PER PERSON, not only per workspace.
--
-- WHY THIS TABLE EXISTS. The remote MCP server answers questions about the ASKING PERSON -
-- `get_balance` takes no arguments and reads whose account to describe from the bearer token.
-- The connector's own `secrets` column holds ONE token, so with it every trader would be shown
-- the balance of whoever connected the server. Personalising the answer therefore requires
-- storing one token PER (connector, person).
--
-- WHY A COMPOSITE PRIMARY KEY RATHER THAN A SURROGATE id. The pair IS the identity: one
-- person cannot hold two tokens for the same server, and a row has no meaning apart from the
-- pair. 0104 takes the same shape for per-agent message flags, so this is the house pattern.
--
-- ON DELETE CASCADE on BOTH sides, deliberately, and this differs from `files.post_id`:
-- a token is not content. When the connector goes, its tokens are dead credentials with no
-- reader; when the person goes, their credential must not outlive them. Leaving either behind
-- would be a live secret belonging to nobody.
--
-- `secrets` holds CIPHERTEXT ONLY, encrypted by the service under purpose
-- `connector-user-secrets` - a DISTINCT purpose from the connector's own, so one leaked key
-- cannot open the other's rows. The column is NOT NULL: a row with no stored token has nothing
-- to say and must not exist.
--
-- No backfill and none is possible: only the person can obtain their own token, and inventing
-- rows would mean inventing credentials. Existing installs simply have none yet, and the
-- connector keeps using its workspace-level token for teammate turns exactly as before.
CREATE TABLE IF NOT EXISTS "connector_user_tokens" (
  "connector_id" uuid NOT NULL,
  "principal_id" uuid NOT NULL,
  "secrets" text NOT NULL,
  "status" text DEFAULT 'connected' NOT NULL,
  "last_error" text,
  "last_error_at" timestamp with time zone,
  "last_used_at" timestamp with time zone,
  "connected_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "connector_user_tokens_pkey" PRIMARY KEY ("connector_id", "principal_id"),
  CONSTRAINT "connector_user_tokens_status_check" CHECK ("status" IN ('connected', 'error'))
);
--> statement-breakpoint
-- @replay: guarded-by IF NOT EXISTS on pg_constraint.conname = 'connector_user_tokens_connector_id_connectors_id_fk'; the block's
-- only action is adding that constraint, so a second run does nothing.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'connector_user_tokens_connector_id_connectors_id_fk'
  ) THEN
    ALTER TABLE "connector_user_tokens"
      ADD CONSTRAINT "connector_user_tokens_connector_id_connectors_id_fk"
      FOREIGN KEY ("connector_id") REFERENCES "public"."connectors"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
-- @replay: guarded-by IF NOT EXISTS on pg_constraint.conname = 'connector_user_tokens_principal_id_principal_id_fk'; the block's
-- only action is adding that constraint, so a second run does nothing.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'connector_user_tokens_principal_id_principal_id_fk'
  ) THEN
    ALTER TABLE "connector_user_tokens"
      ADD CONSTRAINT "connector_user_tokens_principal_id_principal_id_fk"
      FOREIGN KEY ("principal_id") REFERENCES "public"."principal"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
-- The one probe that is not by primary key: "does this person have a token for this connector"
-- is already the PK, but finding a person's tokens across connectors (revocation, an audit of
-- who authorized what, and the cascade path itself) scans by principal.
CREATE INDEX IF NOT EXISTS "connector_user_tokens_principal_idx" ON "connector_user_tokens" ("principal_id");
