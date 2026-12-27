-- Record which version of the Terms/Privacy Policy each user accepted, and when.
-- Existing users have NULLs and are asked to accept on next sign-in.
ALTER TABLE users ADD COLUMN IF NOT EXISTS legal_terms_version text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS legal_accepted_at timestamptz;
