-- Track rituals: hours slept, breathing/meditation and movement minutes, meals eaten on time.

-- Hours slept last night, set by dragging the moon (stored on the wake-up date).
ALTER TABLE daily_checkins ADD COLUMN sleep_minutes smallint CHECK (sleep_minutes BETWEEN 0 AND 1440);

CREATE TABLE activity_logs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('meditation', 'walk', 'exercise')),
  minutes     smallint NOT NULL CHECK (minutes BETWEEN 1 AND 600),
  log_date    date NOT NULL,
  logged_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_logs_user_date ON activity_logs (user_id, log_date, kind);

CREATE TABLE meal_logs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date    date NOT NULL,
  meal        text NOT NULL CHECK (meal IN ('breakfast', 'lunch', 'dinner')),
  eaten_at    timestamptz NOT NULL,
  UNIQUE (user_id, log_date, meal)
);

-- When you aim to eat (local wall-clock times); "on time" = within 45 minutes.
ALTER TABLE user_preferences
  ADD COLUMN breakfast_at time NOT NULL DEFAULT '08:30',
  ADD COLUMN lunch_at time NOT NULL DEFAULT '13:00',
  ADD COLUMN dinner_at time NOT NULL DEFAULT '20:00',
  ADD COLUMN move_goal_minutes smallint NOT NULL DEFAULT 30 CHECK (move_goal_minutes BETWEEN 5 AND 300);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['activity_logs', 'meal_logs']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (user_id = app_current_user_id() OR app_is_system()) '
      'WITH CHECK (user_id = app_current_user_id() OR app_is_system())', t || '_isolation', t);
  END LOOP;
END $$;
