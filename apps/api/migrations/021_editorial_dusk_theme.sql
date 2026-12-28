-- Editorial Dusk becomes the default theme (light + dark); existing themes stay available.
ALTER TABLE user_preferences DROP CONSTRAINT IF EXISTS user_preferences_theme_check;
ALTER TABLE user_preferences
  ADD CONSTRAINT user_preferences_theme_check
  CHECK (theme IN ('dusk','dusk-dark','cars','goals','sports','colourful','balloons','techie'));
ALTER TABLE user_preferences ALTER COLUMN theme SET DEFAULT 'dusk';
