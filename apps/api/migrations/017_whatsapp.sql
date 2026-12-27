-- Daily WhatsApp good-morning message. A number is only ever stored after its owner sent us the
-- one-time code from that WhatsApp account, so nobody can sign up someone else's phone.
CREATE TABLE whatsapp_subscriptions (
  user_id         uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  phone           text UNIQUE,   -- digits with country code; WhatsApp may withhold it (usernames)
  wa_user_id      text UNIQUE,   -- WhatsApp's business-scoped user id
  enabled         boolean NOT NULL DEFAULT true,
  send_at         time NOT NULL DEFAULT '07:00',   -- in the user's own time zone
  link_code       text UNIQUE,
  link_expires_at timestamptz,
  linked_at       timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (linked_at IS NULL OR phone IS NOT NULL OR wa_user_id IS NOT NULL)
);

CREATE TABLE whatsapp_deliveries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  send_date   date NOT NULL,     -- the user's local date
  status      text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'retry', 'sent', 'delivered', 'failed')),
  attempts    smallint NOT NULL DEFAULT 1,
  message_id  text UNIQUE,
  error       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  -- Idempotency: one good morning per person per day, even if the timer runs twice.
  UNIQUE (user_id, send_date)
);

CREATE TRIGGER whatsapp_subscriptions_updated BEFORE UPDATE ON whatsapp_subscriptions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER whatsapp_deliveries_updated BEFORE UPDATE ON whatsapp_deliveries
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE whatsapp_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_subscriptions FORCE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_subscriptions_isolation ON whatsapp_subscriptions
  USING (user_id = app_current_user_id() OR app_is_system())
  WITH CHECK (user_id = app_current_user_id() OR app_is_system());

ALTER TABLE whatsapp_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_deliveries FORCE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_deliveries_isolation ON whatsapp_deliveries
  USING (user_id = app_current_user_id() OR app_is_system())
  WITH CHECK (user_id = app_current_user_id() OR app_is_system());
