-- Where a food's numbers came from: NULL = you typed them; otherwise e.g. "INDB 2024 · ..." or
-- "USDA FDC 123" (the starter list) or "AI estimate".
ALTER TABLE foods ADD COLUMN source text CHECK (char_length(source) <= 120);

-- "Describe it": AI estimates are cached per person, so the same description never costs twice.
-- Each row is one AI call (cache hits add nothing), which is also how the daily cap is counted.
CREATE TABLE food_estimates (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  query       text NOT NULL CHECK (char_length(query) BETWEEN 1 AND 200),  -- normalised food text
  result      jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, query)
);
CREATE INDEX food_estimates_user_created ON food_estimates (user_id, created_at);

ALTER TABLE food_estimates ENABLE ROW LEVEL SECURITY;
ALTER TABLE food_estimates FORCE ROW LEVEL SECURITY;
CREATE POLICY food_estimates_isolation ON food_estimates
  USING (user_id = app_current_user_id() OR app_is_system())
  WITH CHECK (user_id = app_current_user_id() OR app_is_system());
