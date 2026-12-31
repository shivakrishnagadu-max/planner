-- "Anytime" habits: no routine to stack on and no fixed time.
-- anchor_routine / cue_time stay NULL for these; day_period still says where it shows on Today.

-- Drop whichever check constraint currently limits cue_type (its name is a
-- Postgres default from migration 020, but don't rely on that name).
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'habits'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%cue_type%'
  LOOP
    EXECUTE format('ALTER TABLE habits DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE habits ADD CONSTRAINT habits_cue_type_check
  CHECK (cue_type IN ('routine', 'time', 'anytime'));
