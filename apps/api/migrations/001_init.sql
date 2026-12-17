-- My Life Planner – initial schema
-- Conventions: UUID PKs, timestamptz (stored UTC), user_id on every user-owned row,
-- ON DELETE CASCADE from users (account deletion), RLS forced on every user table.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ---------- helpers ----------
-- Current user id for RLS; NULL when not set (then nothing is visible).
CREATE OR REPLACE FUNCTION app_current_user_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid
$$;

-- System context for background jobs (reminder dispatch, nightly diary). Only set by server code.
CREATE OR REPLACE FUNCTION app_is_system() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.system', true), '') = 'on'
$$;

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- ---------- users ----------
CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id   text NOT NULL UNIQUE,              -- Entra object id (oid) / sub
  email         text,
  display_name  text NOT NULL DEFAULT 'Friend',
  timezone      text NOT NULL DEFAULT 'UTC',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_preferences (
  user_id                uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  theme                  text NOT NULL DEFAULT 'balloons'
                         CHECK (theme IN ('cars','goals','sports','colourful','balloons','techie')),
  dashboard_layout       jsonb NOT NULL DEFAULT '[]'::jsonb,
  water_goal_ml          integer NOT NULL DEFAULT 2500 CHECK (water_goal_ml BETWEEN 250 AND 10000),
  sleep_goal_minutes     integer NOT NULL DEFAULT 480 CHECK (sleep_goal_minutes BETWEEN 180 AND 840),
  day_start              time NOT NULL DEFAULT '07:00',
  day_end                time NOT NULL DEFAULT '22:00',
  browser_notifications  boolean NOT NULL DEFAULT true,
  in_app_notifications   boolean NOT NULL DEFAULT true,
  updated_at             timestamptz NOT NULL DEFAULT now()
);

-- ---------- calendar ----------
CREATE TABLE calendar_events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  description  text,
  location     text,
  kind         text NOT NULL DEFAULT 'event'
               CHECK (kind IN ('event','meeting','appointment','birthday','anniversary')),
  category     text NOT NULL DEFAULT 'personal',
  start_at     timestamptz NOT NULL,
  end_at       timestamptz NOT NULL,
  all_day      boolean NOT NULL DEFAULT false,
  rrule        text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (end_at >= start_at)
);
CREATE INDEX calendar_events_user_start ON calendar_events (user_id, start_at);
CREATE INDEX calendar_events_user_recurring ON calendar_events (user_id) WHERE rrule IS NOT NULL;
CREATE INDEX calendar_events_title_trgm ON calendar_events USING gin (title gin_trgm_ops);

-- ---------- tasks ----------
CREATE TABLE tasks (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title             text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  description       text,
  priority          text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','urgent')),
  category          text NOT NULL DEFAULT 'personal',
  due_at            timestamptz,
  estimate_minutes  integer CHECK (estimate_minutes BETWEEN 5 AND 1440),
  scheduled_start   timestamptz,
  is_top_priority   boolean NOT NULL DEFAULT false,
  status            text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed')),
  completed_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tasks_user_status_due ON tasks (user_id, status, due_at);
CREATE INDEX tasks_user_completed ON tasks (user_id, completed_at) WHERE completed_at IS NOT NULL;
CREATE INDEX tasks_user_scheduled ON tasks (user_id, scheduled_start) WHERE scheduled_start IS NOT NULL;

-- ---------- medicines (before reminders: reminders reference them) ----------
CREATE TABLE medicines (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  dosage        text,
  frequency     text NOT NULL DEFAULT 'daily' CHECK (frequency IN ('daily','weekly','as_needed')),
  days_of_week  smallint[],
  times         text[] NOT NULL DEFAULT '{}',
  start_date    date NOT NULL,
  end_date      date,
  remind        boolean NOT NULL DEFAULT true,
  active        boolean NOT NULL DEFAULT true,
  notes         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR end_date >= start_date)
);
CREATE INDEX medicines_user_active ON medicines (user_id, active);

CREATE TABLE medicine_logs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  medicine_id    uuid NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
  status         text NOT NULL CHECK (status IN ('taken','skipped')),
  scheduled_for  timestamptz,
  logged_at      timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX medicine_logs_dose_unique ON medicine_logs (medicine_id, scheduled_for) WHERE scheduled_for IS NOT NULL;
CREATE INDEX medicine_logs_user_logged ON medicine_logs (user_id, logged_at);

-- ---------- reminders & notifications ----------
CREATE TABLE reminders (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title           text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  notes           text,
  start_at        timestamptz NOT NULL,
  rrule           text,
  priority        text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','urgent')),
  channels        text[] NOT NULL DEFAULT '{in_app,browser}',
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','paused')),
  next_fire_at    timestamptz,
  snoozed_until   timestamptz,
  last_fired_at   timestamptz,
  medicine_id     uuid REFERENCES medicines(id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
-- Scheduler hot path: due, active reminders across all users.
CREATE INDEX reminders_due ON reminders (coalesce(snoozed_until, next_fire_at)) WHERE status = 'active';
CREATE INDEX reminders_user ON reminders (user_id, status, next_fire_at);

CREATE TABLE notification_jobs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reminder_id    uuid REFERENCES reminders(id) ON DELETE CASCADE,
  scheduled_for  timestamptz NOT NULL,
  status         text NOT NULL DEFAULT 'delivered' CHECK (status IN ('pending','delivered','failed')),
  attempts       integer NOT NULL DEFAULT 0,
  error          text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  -- Idempotency: one job per reminder occurrence, even if the timer runs twice.
  UNIQUE (reminder_id, scheduled_for)
);

CREATE TABLE notifications (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id         uuid REFERENCES notification_jobs(id) ON DELETE SET NULL,
  reminder_id    uuid REFERENCES reminders(id) ON DELETE SET NULL,
  kind           text NOT NULL DEFAULT 'reminder' CHECK (kind IN ('reminder','medicine','system')),
  title          text NOT NULL,
  body           text,
  scheduled_for  timestamptz NOT NULL,
  read_at        timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_created ON notifications (user_id, created_at DESC);

-- ---------- health ----------
CREATE TABLE water_logs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_ml  integer NOT NULL CHECK (amount_ml BETWEEN 10 AND 5000),
  logged_at  timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX water_logs_user_logged ON water_logs (user_id, logged_at);

CREATE TABLE sleep_logs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bedtime     timestamptz NOT NULL,
  wake_time   timestamptz NOT NULL,
  quality     smallint CHECK (quality BETWEEN 1 AND 5),
  notes       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (wake_time > bedtime)
);
CREATE INDEX sleep_logs_user_wake ON sleep_logs (user_id, wake_time);

CREATE TABLE mood_entries (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mood       smallint NOT NULL CHECK (mood BETWEEN 1 AND 5),
  note       text,
  logged_at  timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mood_entries_user_logged ON mood_entries (user_id, logged_at);

-- ---------- habits ----------
CREATE TABLE habits (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name             text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  icon             text,
  color            text,
  frequency        text NOT NULL DEFAULT 'daily' CHECK (frequency IN ('daily','weekly','custom')),
  target_per_week  smallint CHECK (target_per_week BETWEEN 1 AND 7),
  days_of_week     smallint[],
  archived         boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX habits_user ON habits (user_id, archived);

CREATE TABLE habit_logs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  habit_id    uuid NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  log_date    date NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (habit_id, log_date)
);
CREATE INDEX habit_logs_user_date ON habit_logs (user_id, log_date);

-- ---------- photos ----------
CREATE TABLE photos (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blob_path      text NOT NULL,      -- {userId}/{photoId}/display.webp
  thumb_path     text NOT NULL,      -- {userId}/{photoId}/thumb.webp
  original_path  text,               -- {userId}/{photoId}/original.<ext>
  content_type   text NOT NULL,
  size_bytes     integer NOT NULL,
  width          integer,
  height         integer,
  caption        text,
  taken_on       date NOT NULL,
  category       text NOT NULL DEFAULT 'other',
  pinned         boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX photos_user_taken ON photos (user_id, taken_on DESC);
CREATE INDEX photos_user_pinned ON photos (user_id) WHERE pinned;
CREATE INDEX photos_caption_trgm ON photos USING gin (caption gin_trgm_ops);

CREATE TABLE photo_events (
  photo_id  uuid NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  event_id  uuid NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
  user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (photo_id, event_id)
);
CREATE INDEX photo_events_event ON photo_events (event_id);

-- ---------- diary ----------
CREATE TABLE diary_entries (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entry_date   date NOT NULL,
  kind         text NOT NULL DEFAULT 'journal' CHECK (kind IN ('journal','gratitude','voice_note','note')),
  content      text NOT NULL CHECK (length(content) BETWEEN 1 AND 10000),
  occurred_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX diary_entries_user_date ON diary_entries (user_id, entry_date DESC);
CREATE INDEX diary_entries_content_trgm ON diary_entries USING gin (content gin_trgm_ops);

-- User corrections over automatically derived timeline items. The timeline itself is computed
-- from source records at read time; this table never duplicates them.
CREATE TABLE daily_timeline (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entry_date      date NOT NULL,
  source_type     text NOT NULL,
  source_id       uuid NOT NULL,
  hidden          boolean NOT NULL DEFAULT false,
  label_override  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, entry_date, source_type, source_id)
);

CREATE TABLE daily_summaries (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  period        text NOT NULL DEFAULT 'day' CHECK (period IN ('day','week','month','year')),
  period_start  date NOT NULL,
  content       text NOT NULL,
  generator     text NOT NULL CHECK (generator IN ('ai','template')),
  source_hash   text NOT NULL,     -- hash of the records used; mismatch ⇒ stale
  generated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, period, period_start)
);
CREATE INDEX daily_summaries_content_trgm ON daily_summaries USING gin (content gin_trgm_ops);

-- ---------- goals ----------
CREATE TABLE goals (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  description  text,
  category     text NOT NULL DEFAULT 'personal',
  target_date  date,
  status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active','achieved','paused')),
  achieved_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX goals_user ON goals (user_id, status);

CREATE TABLE goal_milestones (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  goal_id     uuid NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  title       text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  due_date    date,
  done        boolean NOT NULL DEFAULT false,
  done_at     timestamptz,
  position    integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX goal_milestones_goal ON goal_milestones (goal_id, position);
CREATE INDEX goal_milestones_user_done ON goal_milestones (user_id, done_at) WHERE done;

-- ---------- assistant audit (idempotency for confirmed actions) ----------
CREATE TABLE assistant_actions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  nonce        text NOT NULL,
  intent       text NOT NULL,
  result_ref   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, nonce)
);

-- ---------- updated_at triggers ----------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','user_preferences','calendar_events','tasks','medicines','reminders',
    'sleep_logs','habits','photos','diary_entries','daily_timeline','goals','goal_milestones']
  LOOP
    EXECUTE format('CREATE TRIGGER %I_updated BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t, t);
  END LOOP;
END $$;

-- ---------- row-level security ----------
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
CREATE POLICY users_isolation ON users
  USING (id = app_current_user_id() OR app_is_system())
  WITH CHECK (id = app_current_user_id() OR app_is_system());

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['user_preferences','calendar_events','tasks','medicines','medicine_logs','reminders',
    'notification_jobs','notifications','water_logs','sleep_logs','mood_entries','habits','habit_logs','photos',
    'photo_events','diary_entries','daily_timeline','daily_summaries','goals','goal_milestones','assistant_actions']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (user_id = app_current_user_id() OR app_is_system()) '
      'WITH CHECK (user_id = app_current_user_id() OR app_is_system())', t || '_isolation', t);
  END LOOP;
END $$;
