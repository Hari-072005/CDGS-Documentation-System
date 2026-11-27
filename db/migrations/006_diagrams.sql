-- =============================================================
-- CDGS — Phase 6 Migration: Mermaid Diagram Generator
-- Table: diagrams
-- Run in your Supabase SQL Editor.
-- =============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS diagrams (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         TEXT        NOT NULL,
  description  TEXT        DEFAULT '',
  diagram_type TEXT        NOT NULL,
  mermaid_code TEXT        NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for fast user diagram queries and ordering
CREATE INDEX IF NOT EXISTS idx_diagrams_user_id ON diagrams(user_id);
CREATE INDEX IF NOT EXISTS idx_diagrams_updated_at ON diagrams(updated_at DESC);

COMMENT ON TABLE diagrams IS 'User-created software architecture, ER, flowchart, and engineering diagrams rendered with Mermaid.js';

COMMIT;
