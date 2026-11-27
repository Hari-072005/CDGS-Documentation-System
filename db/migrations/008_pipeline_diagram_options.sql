-- =============================================================================
-- Migration 008: Add diagram_options to pipeline_runs and documentation_versions
-- Continuous Documentation Generation System (CDGS)
-- =============================================================================

-- 1. Add diagram_options column to pipeline_runs
ALTER TABLE pipeline_runs
  ADD COLUMN IF NOT EXISTS diagram_options JSONB;

-- 2. Add diagram_options column to documentation_versions
ALTER TABLE documentation_versions
  ADD COLUMN IF NOT EXISTS diagram_options JSONB;

-- 3. Optional GIN index for diagram options query efficiency
CREATE INDEX IF NOT EXISTS idx_pipeline_runs_diagram_options
  ON pipeline_runs USING gin (diagram_options);
