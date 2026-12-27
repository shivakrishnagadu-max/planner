-- Deletion tombstones (privacy-minimal hashes only) prevent a deleted
-- identity silently recreating an empty account on next sign-in.
-- Audit events survive account deletion (no FK) for export/delete evidence.
CREATE TABLE deleted_accounts (
  external_id_hash text PRIMARY KEY,
  email_hash       text,
  deleted_at       timestamptz NOT NULL DEFAULT now(),
  reason           text NOT NULL DEFAULT 'user_request'
);
ALTER TABLE deleted_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE deleted_accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY deleted_accounts_system ON deleted_accounts
  USING (app_is_system()) WITH CHECK (app_is_system());

CREATE TABLE audit_events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid,
  event_type text NOT NULL CHECK (event_type IN ('data_export', 'account_deleted', 'account_delete_failed')),
  metadata   jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_user_created ON audit_events (user_id, created_at DESC);
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events FORCE ROW LEVEL SECURITY;
CREATE POLICY audit_events_isolation ON audit_events
  USING (user_id = app_current_user_id() OR app_is_system())
  WITH CHECK (user_id = app_current_user_id() OR app_is_system());
