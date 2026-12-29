-- Receipt scanning: its own consent, its own usage count, and limits an admin can change.
-- The picture itself is never stored, so there is no table for it.

ALTER TABLE ai_usage_events DROP CONSTRAINT ai_usage_events_feature_check;
ALTER TABLE ai_usage_events ADD CONSTRAINT ai_usage_events_feature_check
  CHECK (feature IN ('assistant', 'plan_my_day', 'food_estimate', 'diary_summary', 'tiny_step', 'receipt_scan'));

ALTER TABLE user_consents DROP CONSTRAINT user_consents_purpose_check;
ALTER TABLE user_consents ADD CONSTRAINT user_consents_purpose_check
  CHECK (purpose IN ('ai_assistant', 'ai_diary', 'voice', 'whatsapp', 'analytics', 'marketing', 'receipt_scan'));
ALTER TABLE user_consent_history DROP CONSTRAINT user_consent_history_purpose_check;
ALTER TABLE user_consent_history ADD CONSTRAINT user_consent_history_purpose_check
  CHECK (purpose IN ('ai_assistant', 'ai_diary', 'voice', 'whatsapp', 'analytics', 'marketing', 'receipt_scan'));

-- Settings for the whole app, changed from the admin view. No personal data or secrets here.
CREATE TABLE app_settings (
  key        text PRIMARY KEY CHECK (key IN ('scan_limits')),
  value      jsonb NOT NULL,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY app_settings_read ON app_settings FOR SELECT USING (true);
CREATE POLICY app_settings_write ON app_settings USING (app_is_system()) WITH CHECK (app_is_system());
