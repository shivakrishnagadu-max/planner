-- "Saved to try": links (Instagram, YouTube, blogs, anything) and plain ideas, with your own note,
-- tags and an optional day to try them. Turning one into a task links the two; finishing the task
-- marks the idea as tried.
CREATE TABLE saved_items (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  url            text CHECK (url ~* '^https?://' AND char_length(url) <= 2000),
  title          text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  note           text CHECK (char_length(note) <= 2000),
  tags           text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 10),
  site           text CHECK (char_length(site) <= 20),
  thumbnail_url  text CHECK (thumbnail_url ~* '^https://' AND char_length(thumbnail_url) <= 2000),
  try_on         date,
  try_at         time,
  status         text NOT NULL DEFAULT 'to_try' CHECK (status IN ('to_try', 'planned', 'tried')),
  task_id        uuid REFERENCES tasks(id) ON DELETE SET NULL,
  done_at        timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX saved_items_user_status ON saved_items (user_id, status, created_at DESC);
CREATE INDEX saved_items_user_try_on ON saved_items (user_id, try_on);
CREATE INDEX saved_items_task ON saved_items (task_id);

ALTER TABLE saved_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved_items FORCE ROW LEVEL SECURITY;
CREATE POLICY saved_items_isolation ON saved_items
  USING (user_id = app_current_user_id() OR app_is_system())
  WITH CHECK (user_id = app_current_user_id() OR app_is_system());
