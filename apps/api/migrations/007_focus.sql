-- Focus zone: one row per focus session (Pomodoro, candle, hourglass, plant or sunset), saved
-- when the session ends. focused_minutes counts only the focus time actually spent (breaks and
-- pauses excluded); completed = the whole planned session ran to the end.
CREATE TABLE focus_sessions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task_id          uuid REFERENCES tasks(id) ON DELETE SET NULL,
  technique        text NOT NULL CHECK (technique IN ('pomodoro', 'candle', 'hourglass', 'plant', 'sunset')),
  planned_minutes  smallint NOT NULL CHECK (planned_minutes BETWEEN 1 AND 600),
  focused_minutes  smallint NOT NULL CHECK (focused_minutes BETWEEN 0 AND 600),
  completed        boolean NOT NULL DEFAULT false,
  started_at       timestamptz NOT NULL,
  ended_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (ended_at >= started_at)
);
CREATE INDEX focus_sessions_user_started ON focus_sessions (user_id, started_at);
CREATE INDEX focus_sessions_task ON focus_sessions (task_id) WHERE task_id IS NOT NULL;

ALTER TABLE focus_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE focus_sessions FORCE ROW LEVEL SECURITY;
CREATE POLICY focus_sessions_isolation ON focus_sessions
  USING (user_id = app_current_user_id() OR app_is_system())
  WITH CHECK (user_id = app_current_user_id() OR app_is_system());
