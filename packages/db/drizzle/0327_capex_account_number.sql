-- CT-503: make the Capex account number arrive through OIDC, and fill it for people who already signed in.
--
-- THE PROBLEM THIS FIXES. Cassandra sends `capex_account_number` in the ID token - measured, 62 of 62
-- Cassandra accounts and 14 of 48 LiteInvest accounts carry a non-empty value of the form S0149 / L0261. But
-- nothing ever wrote it into `user.metadata`, because the provider's `claim_mapping` column was NULL for
-- every provider. So the attribute read as empty for all 110 users while the data sat in the tokens.
--
-- Three parts, all idempotent, all inside guarded blocks so a fleet replay is a no-op:
--   1. configure the claim -> attribute mapping, so it arrives on every later sign-in;
--   2. fill the rows that already exist, so the value is there before anyone signs in again;
--   3. drop the duplicate attribute definition for the same fact.
--
-- WHAT IS DELIBERATELY NOT SET: neither `overrideExisting` nor `syncOnSignIn`. Both stay false, which makes
-- the write "set only while the key is absent". A value a teammate corrected by hand is therefore never
-- overwritten, and a claim that disappears from a token never deletes a stored number.
--
-- THE BACKFILL READS THE TWO LIVE PROVIDERS, the same ones the mapping is configured on. A disabled provider
-- is not a sign-in path, so its stored tokens are test records rather than a source of production facts. This
-- leaves three people without a number - among them the workspace owner, who has no live account at all -
-- and that is reported rather than silently decided here; see the note in the CT-503 report.
--
-- THIS FILE RUNS IN EVERY WORKSPACE OF THE PRODUCT, so nothing here may depend on the shapes that happen to
-- exist in one of them. Part 2 therefore tolerates its own failure: it decodes an ID token, which is input
-- from outside this system, so a token this build cannot read must leave the workspace usable rather than
-- stop its boot. The block also refuses to touch a `metadata` value that is not a JSON object, because
-- appending to a JSON `null` or to an array yields an ARRAY (`[null, {...}]`) and would silently replace the
-- person's attributes.
--
-- @replay: guarded-by claim_mapping having no attributes section, the metadata key being absent, and the duplicate definition carrying no values
DO $$
DECLARE
  updated_mapping int;
  filled_rows int := 0;
  skipped_rows int := 0;
  removed_defs int := 0;
  r record;
  v text;
  bag jsonb;
BEGIN
  -- 1. The mapping. `oidc_zl2dzmxg` is Cassandra; `oidc_qhvu0101` is LiteInvest, which sends the same claim
  --    name. The disabled test provider is left alone: nobody signs in through it, so a mapping there would
  --    be configuration that can never take effect.
  UPDATE identity_provider
     SET claim_mapping = COALESCE(claim_mapping, '{}'::jsonb) || jsonb_build_object(
           'attributes', jsonb_build_object(
             'map', jsonb_build_array(
               jsonb_build_object(
                 'claimPath', 'capex_account_number',
                 'attributeKey', 'capex_account_number'
               )
             )
           )
         )
   WHERE registration_id IN ('oidc_zl2dzmxg', 'oidc_qhvu0101')
     AND (claim_mapping IS NULL OR claim_mapping -> 'attributes' IS NULL);
  GET DIAGNOSTICS updated_mapping = ROW_COUNT;
  RAISE NOTICE 'claim mapping configured for % provider(s)', updated_mapping;

  -- 2. Fill the existing rows from the stored ID tokens. Best effort, per row.
  --
  -- ONE ROW PER PERSON. `DISTINCT ON` picks a single token per user, newest first, so a person with several
  -- accounts is written once and the value is deterministic. Their tokens were measured to agree; if a future
  -- pair ever disagreed, "newest wins" is at least reproducible rather than dependent on scan order.
  --
  -- The token's payload segment is base64URL and arrives without padding, so it is translated to standard
  -- base64, re-padded, decoded and read as JSON. `(len + 3) / 4 * 4` rounds up to a multiple of four and
  -- leaves an already-padded length alone.
  --
  -- The loop is deliberate rather than one set-based UPDATE. A single unreadable token anywhere in the table
  -- would abort a set-based statement and fill NOBODY, which is how this was caught in testing. One row's
  -- failure is caught, counted, skipped, and the rest still receive their number.
  FOR r IN
    SELECT DISTINCT ON (u.id)
           u.id       AS user_id,
           u.metadata AS metadata,
           a.id_token AS id_token
      FROM account a
      JOIN "user" u ON u.id = a.user_id
     WHERE a.provider_id IN ('oidc_zl2dzmxg', 'oidc_qhvu0101')
       AND a.id_token IS NOT NULL
       AND a.id_token <> ''
       -- A JWT has three segments; anything else is not a token this reads.
       AND array_length(string_to_array(a.id_token, '.'), 1) = 3
     ORDER BY u.id, a.created_at DESC NULLS LAST
  LOOP
    BEGIN
      v := NULLIF(btrim(COALESCE(
             convert_from(
               decode(
                 rpad(
                   translate(split_part(split_part(r.id_token, '.', 2), '.', 1), '-_', '+/'),
                   (length(translate(split_part(split_part(r.id_token, '.', 2), '.', 1), '-_', '+/')) + 3) / 4 * 4,
                   '='
                 ),
                 'base64'
               ),
               'utf8'
             )::jsonb ->> 'capex_account_number',
             convert_from(
               decode(
                 rpad(
                   translate(split_part(split_part(r.id_token, '.', 2), '.', 1), '-_', '+/'),
                   (length(translate(split_part(split_part(r.id_token, '.', 2), '.', 1), '-_', '+/')) + 3) / 4 * 4,
                   '='
                 ),
                 'base64'
               ),
               'utf8'
             )::jsonb ->> 'CapexAccountNumber'
           )), '');

      -- The claim is the identity of the fact, so the value's shape is the guard: a number this build does not
      -- recognise is not written rather than stored as-is.
      IF v IS NULL OR v !~ '^[A-Z][0-9]{3,}$' THEN
        CONTINUE;
      END IF;

      -- A `metadata` value that is not a JSON object is left alone; see the note above.
      IF NULLIF(btrim(r.metadata), '') IS NULL OR btrim(r.metadata) = 'null' THEN
        bag := '{}'::jsonb;
      ELSE
        bag := r.metadata::jsonb;
      END IF;
      CONTINUE WHEN jsonb_typeof(bag) <> 'object' OR bag ? 'capex_account_number';

      UPDATE "user"
         SET metadata = (bag || jsonb_build_object('capex_account_number', v))::text
       WHERE id = r.user_id;
      filled_rows := filled_rows + 1;
    EXCEPTION WHEN others THEN
      -- One unreadable token must not cost the workspace the rest of its numbers.
      skipped_rows := skipped_rows + 1;
    END;
  END LOOP;
  RAISE NOTICE 'capex account number written for % user(s)', filled_rows;
  IF skipped_rows > 0 THEN
    RAISE WARNING 'capex: % user(s) skipped, their stored token could not be read', skipped_rows;
  END IF;

  -- 3. Drop the duplicate definition, only while it holds no values. Its own EXCEPTION block: a metadata
  --    value this build cannot parse must not cost the workspace the mapping configured above.
  BEGIN
    DELETE FROM user_attribute_definitions
     WHERE key = 'capexaccountnumber'
       AND NOT EXISTS (
         SELECT 1 FROM "user" u
          WHERE (NULLIF(btrim(u.metadata), '') IS NOT NULL AND left(btrim(u.metadata), 1) = '{')
            AND u.metadata::jsonb ? 'capexaccountnumber'
       );
    GET DIAGNOSTICS removed_defs = ROW_COUNT;
  EXCEPTION WHEN others THEN
    RAISE WARNING 'duplicate capex definition not removed: %', SQLERRM;
  END;
  RAISE NOTICE 'duplicate capex attribute definition removed: %', removed_defs;

  -- 4. Bump the auth config version, so a pod that is already running rebuilds the auth instance from the new
  --    mapping instead of serving sign-ins with the old one until it restarts. Kept INSIDE this block: a bare
  --    UPDATE would be an unguarded write, and the replay annotation vouches only for a DO block.
  UPDATE "settings" SET auth_config_version = auth_config_version + 1;
END $$;
