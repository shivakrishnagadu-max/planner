-- Money tracker: expenses with user-defined tags, monthly budgets, and recurring bills.
-- Amounts are numeric(14,2) in the user's chosen currency (user_preferences.currency).

ALTER TABLE user_preferences
  ADD COLUMN currency text CHECK (currency ~ '^[A-Z]{3}$');   -- NULL until the user picks one

-- ---------- tags ----------
CREATE TABLE expense_tags (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  color       text NOT NULL DEFAULT '#6366f1' CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  emoji       text CHECK (length(emoji) <= 16),
  archived    boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX expense_tags_name ON expense_tags (user_id, lower(name));

-- ---------- recurring bills & subscriptions ----------
CREATE TABLE bills (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name                text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  amount              numeric(14,2) NOT NULL CHECK (amount > 0 AND amount < 1000000000000),
  frequency           text NOT NULL DEFAULT 'monthly' CHECK (frequency IN ('weekly','monthly','quarterly','yearly')),
  next_due            date NOT NULL,
  anchor_day          integer NOT NULL CHECK (anchor_day BETWEEN 1 AND 31),  -- keeps "due on the 31st" from drifting
  tag_id             uuid REFERENCES expense_tags(id) ON DELETE SET NULL,
  payment_method      text CHECK (payment_method IN ('cash','card','upi','bank','wallet','other')),
  remind_days_before  integer CHECK (remind_days_before BETWEEN 0 AND 14),   -- NULL = no reminder
  active              boolean NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bills_due ON bills (user_id, active, next_due);

-- Bill reminders reuse the reminder engine; deleting a bill removes its reminder.
ALTER TABLE reminders ADD COLUMN bill_id uuid REFERENCES bills(id) ON DELETE CASCADE;

-- ---------- expenses ----------
CREATE TABLE expenses (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount          numeric(14,2) NOT NULL CHECK (amount > 0 AND amount < 1000000000000),
  description     text NOT NULL CHECK (length(description) BETWEEN 1 AND 200),
  note            text CHECK (length(note) <= 1000),
  spent_at        timestamptz NOT NULL,
  spent_date      date NOT NULL,              -- local calendar date in the user's zone at write time
  payment_method  text CHECK (payment_method IN ('cash','card','upi','bank','wallet','other')),
  bill_id         uuid REFERENCES bills(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX expenses_user_date ON expenses (user_id, spent_date DESC, spent_at DESC);
CREATE INDEX expenses_description_trgm ON expenses USING gin (description gin_trgm_ops);

CREATE TABLE expense_tag_links (
  expense_id  uuid NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  tag_id      uuid NOT NULL REFERENCES expense_tags(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (expense_id, tag_id)
);
CREATE INDEX expense_tag_links_tag ON expense_tag_links (tag_id);

-- ---------- monthly budgets (overall when tag_id IS NULL, else per tag) ----------
CREATE TABLE budgets (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tag_id         uuid REFERENCES expense_tags(id) ON DELETE CASCADE,
  monthly_limit  numeric(14,2) NOT NULL CHECK (monthly_limit > 0 AND monthly_limit < 1000000000000),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (user_id, tag_id)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['expense_tags','bills','expenses','budgets']
  LOOP
    EXECUTE format('CREATE TRIGGER %I_updated BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t, t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['expense_tags','bills','expenses','expense_tag_links','budgets']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (user_id = app_current_user_id() OR app_is_system()) '
      'WITH CHECK (user_id = app_current_user_id() OR app_is_system())', t || '_isolation', t);
  END LOOP;
END $$;
