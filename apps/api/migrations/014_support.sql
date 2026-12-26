-- Help & support: private conversations between a user and the Dayvune team.
-- (013 is reserved by the WhatsApp branch.)
CREATE TABLE support_requests (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref             bigint GENERATED ALWAYS AS IDENTITY (START WITH 1001) UNIQUE,
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic           text NOT NULL CHECK (topic IN ('billing', 'refund', 'bug', 'account', 'idea', 'other')),
  subject         text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 120),
  status          text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'answered', 'closed')),
  unread          boolean NOT NULL DEFAULT false,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_requests_user ON support_requests (user_id, last_message_at DESC);
CREATE INDEX support_requests_status ON support_requests (status, last_message_at);

CREATE TABLE support_messages (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES support_requests(id) ON DELETE CASCADE,
  -- The person the conversation belongs to, whoever wrote the message.
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender     text NOT NULL CHECK (sender IN ('user', 'team')),
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX support_messages_request ON support_messages (request_id, created_at);

CREATE TRIGGER support_requests_updated BEFORE UPDATE ON support_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE support_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY support_requests_isolation ON support_requests
  USING (user_id = app_current_user_id() OR app_is_system())
  WITH CHECK (user_id = app_current_user_id() OR app_is_system());

ALTER TABLE support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_messages FORCE ROW LEVEL SECURITY;
-- A user can only ever write as themselves; team replies need the system context.
CREATE POLICY support_messages_isolation ON support_messages
  USING (user_id = app_current_user_id() OR app_is_system())
  WITH CHECK ((user_id = app_current_user_id() AND sender = 'user') OR app_is_system());

-- In-app path a notification opens (e.g. a support reply).
ALTER TABLE notifications ADD COLUMN link text CHECK (link LIKE '/%' AND link NOT LIKE '//%');
