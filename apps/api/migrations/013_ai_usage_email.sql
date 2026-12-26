-- Per-user AI usage/cost tracking and deduped transactional plan emails.
CREATE TABLE ai_usage_events (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  feature               text NOT NULL CHECK (feature IN ('assistant', 'plan_my_day', 'food_estimate', 'diary_summary')),
  model                 text,
  deployment            text,
  status                text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'success', 'failure', 'blocked')),
  prompt_tokens         integer NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
  completion_tokens     integer NOT NULL DEFAULT 0 CHECK (completion_tokens >= 0),
  total_tokens          integer NOT NULL DEFAULT 0 CHECK (total_tokens >= 0),
  estimated_cost_paise  numeric(14,4) NOT NULL DEFAULT 0 CHECK (estimated_cost_paise >= 0),
  metadata              jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_usage_events_user_created ON ai_usage_events (user_id, created_at DESC);
CREATE INDEX ai_usage_events_user_month_status ON ai_usage_events (user_id, status, created_at DESC);
CREATE TRIGGER ai_usage_events_updated BEFORE UPDATE ON ai_usage_events
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
ALTER TABLE ai_usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_usage_events FORCE ROW LEVEL SECURITY;
CREATE POLICY ai_usage_events_isolation ON ai_usage_events
  USING (user_id = app_current_user_id() OR app_is_system())
  WITH CHECK (user_id = app_current_user_id() OR app_is_system());

CREATE TABLE email_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type            text NOT NULL CHECK (type IN (
                    'payment_completed', 'renewal_completed',
                    'renewal_reminder_7d', 'renewal_reminder_1d', 'plan_expired')),
  dedupe_key      text NOT NULL,
  recipient       text,
  status          text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'sent', 'skipped', 'failed', 'disabled')),
  provider        text,
  provider_id     text,
  subject         text,
  metadata        jsonb NOT NULL DEFAULT '{}'::jsonb,
  error           text,
  sent_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, type, dedupe_key)
);
CREATE INDEX email_events_user_created ON email_events (user_id, created_at DESC);
CREATE INDEX email_events_status_created ON email_events (status, created_at DESC);
CREATE TRIGGER email_events_updated BEFORE UPDATE ON email_events
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
ALTER TABLE email_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_events FORCE ROW LEVEL SECURITY;
CREATE POLICY email_events_isolation ON email_events
  USING (user_id = app_current_user_id() OR app_is_system())
  WITH CHECK (user_id = app_current_user_id() OR app_is_system());
