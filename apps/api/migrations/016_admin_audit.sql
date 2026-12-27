-- Who opened whose page in the admin view. Written and read by the server only.
CREATE TABLE admin_audit (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id       uuid REFERENCES users(id) ON DELETE SET NULL,
  target_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action         text NOT NULL CHECK (action IN ('view_user')),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_target ON admin_audit (target_user_id, created_at DESC);

ALTER TABLE admin_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_audit FORCE ROW LEVEL SECURITY;
CREATE POLICY admin_audit_system ON admin_audit USING (app_is_system()) WITH CHECK (app_is_system());

-- The admin overview and lists look across all users.
CREATE INDEX billing_orders_paid_at ON billing_orders (paid_at) WHERE status = 'paid';
CREATE INDEX user_entitlements_period_end ON user_entitlements (period_end) WHERE plan <> 'free';
