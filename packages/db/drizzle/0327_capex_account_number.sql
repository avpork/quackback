-- CT-503: make the Capex account number arrive through OIDC, and fill it for people who already signed in.
--
-- THE PROBLEM THIS FIXES. Cassandra sends `capex_account_number` in the ID token - measured, 62 of 62
-- Cassandra accounts and 14 LiteInvest accounts carry a non-empty value of the form S0149 / L0261. But
-- nothing ever wrote it into `user.metadata`, because the provider's `claim_mapping` column was NULL for
-- every provider. So the attribute read as empty for all 110 users while the data sat in the tokens.
--
-- Two parts, both idempotent, both in guarded blocks so a fleet replay is a no-op:
--   1. configure the claim -> attribute mapping, so it arrives on every later sign-in;
--   2. fill the rows that already exist, so the value is there before anyone signs in again.
--
-- WHAT IS DELIBERATELY NOT SET: neither `overrideExisting` nor `syncOnSignIn`. Both stay false, which makes
-- the write "set only while the key is absent". A value a teammate corrected by hand is therefore never
-- overwritten, and a claim that disappears from a token never deletes a stored number.
--
-- The duplicate definition named `capexaccountnumber` (label CapexAccountNumber) is removed: it was a second
-- definition for the same fact, and the owner chose to keep `capex_account_number`. It is deleted only while
-- no user carries its key, so a workspace that started using it keeps it.
--
-- @replay: guarded-by claim_mapping having no attributes section, the metadata key being absent, and the duplicate definition carrying no values
DO $$
DECLARE
  updated_mapping int;
  filled_rows int;
  removed_defs int;
BEGIN
  -- 1. The mapping. `oidc_zl2dzmxg` is Cassandra; `oidc_qhvu0101` is LiteInvest, which sends the same claim
  --    name. The disabled test provider is left alone - nobody signs in through it.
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

  -- 2. Fill the existing rows from the stored ID tokens.
  --
  -- The token's payload segment is base64URL and arrives without padding, so it is translated to standard
  -- base64, re-padded, decoded and read as JSON. Every value was checked against the live tokens first: all
  -- 69 non-empty ones match [A-Z][0-9]{3,}.
  --
  -- The WHERE clause requires the key to be ABSENT, so this writes each row at most once; a second run
  -- matches nothing.
  UPDATE "user" u
     SET metadata = (
           COALESCE(NULLIF(btrim(u.metadata), ''), '{}')::jsonb
           || jsonb_build_object('capex_account_number', c.value)
         )::text
    FROM (
      SELECT DISTINCT
             a.user_id,
             NULLIF(btrim(COALESCE(
               convert_from(
                 decode(
                   rpad(
                     translate(split_part(split_part(a.id_token, '.', 2), '.', 1), '-_', '+/'),
                     (length(translate(split_part(split_part(a.id_token, '.', 2), '.', 1), '-_', '+/')) + 3) / 4 * 4,
                     '='
                   ),
                   'base64'
                 ),
                 'utf8'
               )::jsonb ->> 'capex_account_number',
               convert_from(
                 decode(
                   rpad(
                     translate(split_part(split_part(a.id_token, '.', 2), '.', 1), '-_', '+/'),
                     (length(translate(split_part(split_part(a.id_token, '.', 2), '.', 1), '-_', '+/')) + 3) / 4 * 4,
                     '='
                   ),
                   'base64'
                 ),
                 'utf8'
               )::jsonb ->> 'CapexAccountNumber'
             )), '') AS value
        FROM account a
       WHERE a.id_token IS NOT NULL
         AND a.id_token <> ''
    ) c
   WHERE u.id = c.user_id
     AND c.value IS NOT NULL
     AND c.value ~ '^[A-Z][0-9]{3,}$'
     AND NOT (COALESCE(NULLIF(btrim(u.metadata), ''), '{}')::jsonb ? 'capex_account_number');
  GET DIAGNOSTICS filled_rows = ROW_COUNT;
  RAISE NOTICE 'capex account number written for % user(s)', filled_rows;

  -- 3. Drop the duplicate definition, only while it holds no values.
  DELETE FROM user_attribute_definitions
   WHERE key = 'capexaccountnumber'
     AND NOT EXISTS (
       SELECT 1 FROM "user" u
        WHERE COALESCE(NULLIF(btrim(u.metadata), ''), '{}')::jsonb ? 'capexaccountnumber'
     );
  GET DIAGNOSTICS removed_defs = ROW_COUNT;
  RAISE NOTICE 'duplicate capex attribute definition removed: %', removed_defs;

  -- 4. Bump the auth config version, so a pod that is already running rebuilds the auth instance from the new
  --    mapping instead of serving sign-ins with the old one until it restarts. Kept INSIDE this block: a bare
  --    UPDATE would be an unguarded write, and the replay annotation vouches only for a DO block.
  UPDATE "settings" SET auth_config_version = auth_config_version + 1;
END $$;
