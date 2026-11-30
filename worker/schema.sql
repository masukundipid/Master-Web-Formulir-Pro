CREATE TABLE IF NOT EXISTS submissions_queue (
  id TEXT PRIMARY KEY,
  submitted_at TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  package_id TEXT NOT NULL,
  package_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unique_code INTEGER NOT NULL,
  total_amount INTEGER NOT NULL,
  ocr_status TEXT NOT NULL DEFAULT '-',
  custom_fields_json TEXT NOT NULL DEFAULT '{}',
  receipt_filename TEXT NOT NULL,
  receipt_mime TEXT NOT NULL,
  receipt_base64 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SYNCED')),
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_submissions_status_created
  ON submissions_queue (status, created_at ASC);

CREATE TABLE IF NOT EXISTS dedup_registry (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dedup_phone
  ON dedup_registry (phone);

CREATE INDEX IF NOT EXISTS idx_dedup_email
  ON dedup_registry (email);

CREATE TABLE IF NOT EXISTS rate_limits (
  ip TEXT PRIMARY KEY,
  hit_count INTEGER NOT NULL DEFAULT 1,
  window_start INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_window
  ON rate_limits (window_start);
