-- CT-503: "All Cassandra Users" keeps only people who HAVE an account number, and the attribute's label reads
-- as a person would write it.
--
-- THE RULE WAS MATCHING EVERYONE. It read:
--
--   {"match": "any", "conditions": [
--      {"is_set",     "metadata_key", "capexaccountnumber"},
--      {"is_set",     "metadata_key", "capex_account_number"},
--      {"is_not_set", "metadata_key", "capexaccountnumber"}]}
--
-- `match: any` is OR, and the third condition ("the camelCase key is absent") was true for every person while
-- the attribute held no value at all. So the segment named "All Cassandra Users" listed all 102 identified
-- users. The owner's intent, stated plainly: the segment holds those who have an account number, and those
-- who do not are excluded from it - while `All User` (everyone with an email) still contains them.
--
-- The new rule is a single condition with `match: all`, the least ambiguous way to say "has a number":
--
--   {"match": "all", "conditions": [{"is_set", "metadata_key", "capex_account_number"}]}
--
-- The camelCase key is gone because migration 0327 removed its definition and nothing writes it any more.
--
-- WHAT THIS SEGMENT COVERS, and what it therefore cannot: segment evaluation resolves IDENTIFIED END-USERS
-- only (`role='user' AND type='user' AND test_owner_principal_id IS NULL`). Four of the 66 people carrying a
-- number are teammates (`admin`/`member`), so the segment matches 62 of them. `All User` is built the same
-- way and also holds 102. That is how segments work rather than a defect in this rule, and it is stated here
-- because 62 otherwise looks like 4 people were lost.
--
-- THE RECOMPUTE IS NOT DONE HERE. `user_segments` is a hot table written by the segment domain, so the rule
-- change and the membership it implies have different owners. The segment runs an enabled hourly schedule
-- (`0 * * * *`) and all 102 of its rows are `added_by='dynamic'` - exactly the set `evaluateDynamicSegment`
-- removes - so the composition corrects itself on the next tick. See the CT-503 report for forcing it sooner.
--
-- @replay: guarded-by the old rule's is_not_set condition and the technical label, both of which a first apply removes
DO $$
DECLARE
  rule_rows int := 0;
  label_rows int := 0;
BEGIN
  -- 1. The rule. Guarded on the OLD condition still being present, so a rule the owner has since edited by
  --    hand is never overwritten: the UPDATE matches nothing and their version stands.
  UPDATE segments
     SET rules = '{"match":"all","conditions":[{"attribute":"metadata_key","operator":"is_set","metadataKey":"capex_account_number"}]}'::jsonb,
         updated_at = now()
   WHERE name = 'All Cassandra Users'
     AND type = 'dynamic'
     AND rules @> '{"conditions":[{"attribute":"metadata_key","operator":"is_not_set","metadataKey":"capexaccountnumber"}]}'::jsonb;
  GET DIAGNOSTICS rule_rows = ROW_COUNT;

  -- 2. The label. It showed the raw key, which is what the owner saw on the settings page. Guarded on that
  --    exact value, so a label they have since chosen themselves is left alone.
  UPDATE user_attribute_definitions
     SET label = 'Счет',
         updated_at = now()
   WHERE key = 'capex_account_number'
     AND label = 'capex_account_number';
  GET DIAGNOSTICS label_rows = ROW_COUNT;

  RAISE NOTICE 'capex: segment rule rewritten on % row(s), attribute label updated on % row(s)', rule_rows, label_rows;
END $$;
