-- Razorpay billing: orders we create server-side and the entitlement each paid
-- order activates. Prices: Founding ₹99/year (internal cap 500 paid), Base
-- ₹299/year, AI Premium ₹499/year. Amounts are stored in paise.
CREATE TABLE billing_orders (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan                text NOT NULL CHECK (plan IN ('founding', 'base', 'ai_premium')),
  amount_paise        integer NOT NULL CHECK (amount_paise > 0),
  currency            text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  status              text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'failed')),
  founding            boolean NOT NULL DEFAULT false,
  razorpay_order_id   text UNIQUE,
  razorpay_payment_id text UNIQUE,
  paid_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX billing_orders_user_created ON billing_orders (user_id, created_at DESC);
-- Founding-cap checks count paid founding orders (plus fresh reservations).
CREATE INDEX billing_orders_founding ON billing_orders (status, created_at) WHERE founding;

CREATE TABLE user_entitlements (
  user_id         uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plan            text NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'founding', 'base', 'ai_premium')),
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'cancelled')),
  period_start    timestamptz,
  period_end      timestamptz,
  founding        boolean NOT NULL DEFAULT false,
  source_order_id uuid REFERENCES billing_orders(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER billing_orders_updated BEFORE UPDATE ON billing_orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER user_entitlements_updated BEFORE UPDATE ON user_entitlements
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE billing_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_orders FORCE ROW LEVEL SECURITY;
CREATE POLICY billing_orders_isolation ON billing_orders
  USING (user_id = app_current_user_id() OR app_is_system())
  WITH CHECK (user_id = app_current_user_id() OR app_is_system());

ALTER TABLE user_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_entitlements FORCE ROW LEVEL SECURITY;
CREATE POLICY user_entitlements_isolation ON user_entitlements
  USING (user_id = app_current_user_id() OR app_is_system())
  WITH CHECK (user_id = app_current_user_id() OR app_is_system());
