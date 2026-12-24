-- Water: your own glass size, and a daily goal that follows your weight unless you set one yourself.
ALTER TABLE user_preferences ADD COLUMN glass_ml smallint NOT NULL DEFAULT 250 CHECK (glass_ml BETWEEN 100 AND 1000);
ALTER TABLE user_preferences ADD COLUMN water_goal_auto boolean NOT NULL DEFAULT true;
-- Anyone who already changed the goal keeps it.
UPDATE user_preferences SET water_goal_auto = false WHERE water_goal_ml <> 2500;

-- Body: an optional target weight (for "lose a little" / "gain a little", or the weight to stay around).
ALTER TABLE body_profiles ADD COLUMN target_weight_kg numeric(4,1) CHECK (target_weight_kg BETWEEN 20 AND 300);
