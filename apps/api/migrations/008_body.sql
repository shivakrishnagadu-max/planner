-- Body & food: height and the inputs for daily targets, a weight log, "my foods" (entered once,
-- then one tap) and the food log. Daily targets are worked out from these and can be overridden.

CREATE TABLE body_profiles (
  user_id           uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  height_cm         numeric(4,1) CHECK (height_cm BETWEEN 50 AND 250),
  sex               text CHECK (sex IN ('female', 'male')),            -- NULL = prefer not to say
  birth_year        smallint CHECK (birth_year BETWEEN 1900 AND 2100),
  activity          text NOT NULL DEFAULT 'light' CHECK (activity IN ('sedentary', 'light', 'moderate', 'active', 'very_active')),
  goal              text NOT NULL DEFAULT 'maintain' CHECK (goal IN ('lose', 'maintain', 'gain')),
  -- Your own targets; NULL = use the suggested one.
  calories_target   smallint CHECK (calories_target BETWEEN 800 AND 6000),
  protein_target_g  smallint CHECK (protein_target_g BETWEEN 10 AND 400),
  fiber_target_g    smallint CHECK (fiber_target_g BETWEEN 5 AND 120),
  show_bmi          boolean NOT NULL DEFAULT true,
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE weight_logs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date    date NOT NULL,
  weight_kg   numeric(5,1) NOT NULL CHECK (weight_kg BETWEEN 2 AND 500),
  logged_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, log_date)
);

CREATE TABLE foods (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  portion     text CHECK (char_length(portion) <= 60),               -- e.g. "2 rotis", "1 bowl"
  emoji       text CHECK (char_length(emoji) <= 16),
  kcal        smallint NOT NULL CHECK (kcal BETWEEN 0 AND 5000),
  protein_g   numeric(5,1) NOT NULL DEFAULT 0 CHECK (protein_g BETWEEN 0 AND 500),
  fiber_g     numeric(5,1) NOT NULL DEFAULT 0 CHECK (fiber_g BETWEEN 0 AND 200),
  archived    boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX foods_user ON foods (user_id) WHERE NOT archived;

-- Each log keeps its own copy of the numbers, so editing a food later never rewrites the past.
CREATE TABLE food_logs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date    date NOT NULL,
  meal        text NOT NULL CHECK (meal IN ('breakfast', 'lunch', 'dinner', 'snack')),
  food_id     uuid REFERENCES foods(id) ON DELETE SET NULL,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  emoji       text CHECK (char_length(emoji) <= 16),
  servings    numeric(4,2) NOT NULL DEFAULT 1 CHECK (servings > 0 AND servings <= 20),
  kcal        integer NOT NULL CHECK (kcal BETWEEN 0 AND 50000),
  protein_g   numeric(6,1) NOT NULL DEFAULT 0 CHECK (protein_g >= 0),
  fiber_g     numeric(6,1) NOT NULL DEFAULT 0 CHECK (fiber_g >= 0),
  logged_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX food_logs_user_date ON food_logs (user_id, log_date);
CREATE INDEX food_logs_food ON food_logs (food_id) WHERE food_id IS NOT NULL;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['body_profiles', 'weight_logs', 'foods', 'food_logs']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (user_id = app_current_user_id() OR app_is_system()) '
      'WITH CHECK (user_id = app_current_user_id() OR app_is_system())', t || '_isolation', t);
  END LOOP;
END $$;
