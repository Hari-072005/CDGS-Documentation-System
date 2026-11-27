-- =============================================================
-- CDGS — Migration: Project-Aware Diagram & Documentation Integration
-- Extends diagrams table with repository and document associations
-- =============================================================

BEGIN;

ALTER TABLE diagrams
  ADD COLUMN IF NOT EXISTS repository_id UUID REFERENCES repositories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS document_id   UUID REFERENCES documents(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS section       TEXT DEFAULT 'append',
  ADD COLUMN IF NOT EXISTS caption       TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS figure_number TEXT DEFAULT 'Figure 1',
  ADD COLUMN IF NOT EXISTS project_model JSONB DEFAULT '{}';

-- Fast lookup indexes
CREATE INDEX IF NOT EXISTS idx_diagrams_repository_id ON diagrams(repository_id);
CREATE INDEX IF NOT EXISTS idx_diagrams_document_id   ON diagrams(document_id);

COMMENT ON COLUMN diagrams.repository_id IS 'Associated repository for project-aware diagrams';
COMMENT ON COLUMN diagrams.document_id   IS 'Associated documentation artifact when inserted into documentation';
COMMENT ON COLUMN diagrams.caption       IS 'Figure caption displayed in PDF, Word, and Markdown';
COMMENT ON COLUMN diagrams.figure_number IS 'Formal figure number (e.g. Figure 1)';

COMMIT;
