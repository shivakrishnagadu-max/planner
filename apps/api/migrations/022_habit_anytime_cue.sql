-- "Anytime" habits: no routine to stack on and no fixed time.
-- anchor_routine / cue_time stay NULL for these; day_period still says where it shows on Today.

ALTER TABLE habits DROP CONSTRAINT habits_cue_type_check;
ALTER TABLE habits ADD CONSTRAINT habits_cue_type_check
  CHECK (cue_type IN ('routine', 'time', 'anytime'));
