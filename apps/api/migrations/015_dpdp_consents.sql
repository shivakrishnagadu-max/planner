-- DPDP granular consent: current state per purpose + append-only evidence history.
-- Default is OFF: no row in user_consents means consent was not granted.
CREATE TABLE user_consents (
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose       text NOT NULL CHECK (purpose IN (
                  'ai_assistant', 'ai_diary', 'voice', 'whatsapp', 'analytics', 'marketing')),
  granted       boolean NOT NULL DEFAULT false,
  version       text NOT NULL,
  source        text NOT NULL CHECK (source IN ('signup', 'settings', 'api')),
  granted_at    timestamptz,
  withdrawn_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, purpose),
  CHECK ((granted AND granted_at IS NOT NULL) OR (NOT granted))
);
CREATE INDEX user_consents_user_granted ON user_consents (user_id, granted);
CREATE TRIGGER user_consents_updated BEFORE UPDATE ON user_consents
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
ALTER TABLE user_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_consents FORCE ROW LEVEL SECURITY;
CREATE POLICY user_consents_isolation ON user_consents
  USING (user_id = app_current_user_id() OR app_is_system())
  WITH CHECK (user_id = app_current_user_id() OR app_is_system());

CREATE TABLE user_consent_history (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose       text NOT NULL CHECK (purpose IN (
                  'ai_assistant', 'ai_diary', 'voice', 'whatsapp', 'analytics', 'marketing')),
  granted       boolean NOT NULL,
  version       text NOT NULL,
  source        text NOT NULL CHECK (source IN ('signup', 'settings', 'api')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX user_consent_history_user_created ON user_consent_history (user_id, created_at DESC);
ALTER TABLE user_consent_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_consent_history FORCE ROW LEVEL SECURITY;
CREATE POLICY user_consent_history_isolation ON user_consent_history
  USING (user_id = app_current_user_id() OR app_is_system())
  WITH CHECK (user_id = app_current_user_id() OR app_is_system());
