-- =============================================================
-- CDGS — Migration 009: Auth Sessions & Session Management
-- Combined Inactivity (30 min) and Absolute (8 hr) Expiration
-- Run AFTER 008 in Supabase SQL Editor.
-- =============================================================

BEGIN;

-- 1. Modify users table to allow local login alongside GitHub OAuth and audit 2FA verification
ALTER TABLE users
  ALTER COLUMN github_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS password_hash TEXT,
  ADD COLUMN IF NOT EXISTS github_2fa_verified_at TIMESTAMPTZ;

COMMENT ON COLUMN users.password_hash IS
  'Securely hashed password (PBKDF2/scrypt with salt) for non-OAuth login.';

COMMENT ON COLUMN users.github_2fa_verified_at IS
  'Timestamp of the latest verified GitHub Two-Factor Authentication check.';

-- 2. Create sessions table
CREATE TABLE IF NOT EXISTS sessions (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_token_hash  TEXT        NOT NULL UNIQUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_activity_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  idle_expires_at     TIMESTAMPTZ NOT NULL,
  absolute_expires_at TIMESTAMPTZ NOT NULL,
  revoked_at          TIMESTAMPTZ DEFAULT NULL,
  user_agent          TEXT,
  ip_address          TEXT
);

COMMENT ON TABLE sessions IS
  'Server-side application sessions with sliding inactivity (30m) and absolute (8h) expiration.';

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(session_token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_idle_expires ON sessions(idle_expires_at);
CREATE INDEX IF NOT EXISTS idx_sessions_absolute_expires ON sessions(absolute_expires_at);
CREATE INDEX IF NOT EXISTS idx_sessions_revoked_at ON sessions(revoked_at);

COMMIT;

