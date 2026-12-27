-- Atomic Habits touches: 2-minute shrink, habit stacking (cue + moment of the day).
-- "Never miss twice" is derived from habit_logs at read time, so it needs no columns.
-- tasks, habits and ai_usage_events keep their existing row-level security policies.

ALTER TABLE tasks
  ADD COLUMN rollover_count integer NOT NULL DEFAULT 0 CHECK (rollover_count >= 0),
  ADD COLUMN is_shrunk      boolean NOT NULL DEFAULT false,
  ADD COLUMN original_title text CHECK (length(original_title) BETWEEN 1 AND 200),
  ADD CONSTRAINT tasks_shrunk_has_original CHECK (NOT is_shrunk OR original_title IS NOT NULL);

ALTER TABLE habits
  ADD COLUMN cue_type       text NOT NULL DEFAULT 'routine' CHECK (cue_type IN ('routine', 'time')),
  ADD COLUMN anchor_routine text CHECK (length(anchor_routine) BETWEEN 1 AND 80),
  ADD COLUMN cue_time       text CHECK (cue_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  -- NULL = no moment picked yet (every habit made before this migration): shown under "Any time".
  ADD COLUMN day_period     text CHECK (day_period IN ('morning', 'day', 'evening')),
  ADD COLUMN is_shrunk      boolean NOT NULL DEFAULT false,
  ADD COLUMN original_name  text CHECK (length(original_name) BETWEEN 1 AND 120),
  ADD CONSTRAINT habits_shrunk_has_original CHECK (NOT is_shrunk OR original_name IS NOT NULL);

-- Suggestions for a 2-minute first step are counted against the same monthly AI allowance.
ALTER TABLE ai_usage_events DROP CONSTRAINT ai_usage_events_feature_check;
ALTER TABLE ai_usage_events ADD CONSTRAINT ai_usage_events_feature_check
  CHECK (feature IN ('assistant', 'plan_my_day', 'food_estimate', 'diary_summary', 'tiny_step'));
