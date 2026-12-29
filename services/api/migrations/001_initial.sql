-- FormFlow Neon PostgreSQL Initial Schema
-- Run via controlled migration step before starting production API with DATABASE_URL.
-- All scanned documents remain private (never stored in public URLs).

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  batch_id TEXT REFERENCES batches(id) ON DELETE SET NULL,
  processing_status TEXT NOT NULL,
  section_statuses JSONB NOT NULL,
  form_data JSONB NOT NULL,
  is_dev_fixture BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_students_batch_id ON students(batch_id);
CREATE INDEX IF NOT EXISTS idx_students_processing_status ON students(processing_status);

-- Document bytes are kept private (either in private object storage referenced by
-- storage_key, or private BYTEA column when PRIVATE_DOC_STORAGE_MODE=postgres).
CREATE TABLE IF NOT EXISTS scanned_pages (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  page_number INTEGER NOT NULL CHECK (page_number > 0),
  mime_type TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  blur_score DOUBLE PRECISION,
  storage_key TEXT NOT NULL UNIQUE,
  content_bytes BYTEA,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scanned_pages_student_id ON scanned_pages(student_id);

CREATE TABLE IF NOT EXISTS ocr_runs (
  student_id TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  ocr_provider_id TEXT NOT NULL,
  ai_provider_id TEXT NOT NULL,
  pages JSONB NOT NULL,
  stage_traces JSONB NOT NULL,
  warnings JSONB NOT NULL,
  validation_issue_count INTEGER NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS activity_events (
  id TEXT PRIMARY KEY,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  student_id TEXT REFERENCES students(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_activity_events_timestamp ON activity_events(timestamp DESC);

INSERT INTO schema_migrations (version)
VALUES ('001_initial')
ON CONFLICT (version) DO NOTHING;
