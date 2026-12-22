-- Simpler planner: one-tap daily check-ins, reminders that belong to tasks, optional water tracking.
-- Nothing is dropped: features that were hidden keep their data.

-- One row per day. sleep: 1 = rough, 2 = okay, 3 = great (a morning tap instead of bed/wake times).
CREATE TABLE daily_checkins (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  checkin_date  date NOT NULL,
  sleep         smallint CHECK (sleep BETWEEN 1 AND 3),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, checkin_date)
);
CREATE TRIGGER daily_checkins_updated BEFORE UPDATE ON daily_checkins FOR EACH ROW EXECUTE FUNCTION set_updated_at();
ALTER TABLE daily_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_checkins FORCE ROW LEVEL SECURITY;
CREATE POLICY daily_checkins_isolation ON daily_checkins
  USING (user_id = app_current_user_id() OR app_is_system())
  WITH CHECK (user_id = app_current_user_id() OR app_is_system());

-- "Remind me" on a task: the reminder is owned by the task and goes away with it.
ALTER TABLE reminders ADD COLUMN task_id uuid REFERENCES tasks(id) ON DELETE CASCADE;
CREATE INDEX reminders_task ON reminders (task_id) WHERE task_id IS NOT NULL;

-- Water tracking is opt-in in the simplified planner.
ALTER TABLE user_preferences ADD COLUMN track_water boolean NOT NULL DEFAULT false;
