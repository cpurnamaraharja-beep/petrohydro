-- ============================================================================
-- PETROHYDRO v4.0 — RELATIONAL DATABASE SCHEMA (SQLite / PostgreSQL Compatible)
-- Entities: users, projects, calculations, calculation_revisions, audit_logs
-- ============================================================================

PRAGMA foreign_keys = ON;

-- 1. USERS (Process / Piping Engineers, Reviewers, Admins)
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  full_name     TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'engineer' CHECK (role IN ('engineer', 'reviewer', 'admin')),
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. PROJECTS (Oil & Gas Facilities / EPC Projects)
CREATE TABLE IF NOT EXISTS projects (
  id            TEXT PRIMARY KEY,
  code          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  client_name   TEXT DEFAULT '',
  location      TEXT DEFAULT '',
  owner_id      TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 3. CALCULATIONS (Pump & Piping Hydraulic Datasheets per Tag)
CREATE TABLE IF NOT EXISTS calculations (
  id                TEXT PRIMARY KEY,
  project_id        TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  pump_tag          TEXT NOT NULL,
  title             TEXT NOT NULL,
  revision          TEXT NOT NULL DEFAULT 'Rev. 0 (IFA)',
  unit_system       TEXT NOT NULL DEFAULT 'SI' CHECK (unit_system IN ('SI', 'US')),
  fluid_name        TEXT NOT NULL,
  input_json        TEXT NOT NULL,   -- Full normalized SI input payload
  result_json       TEXT NOT NULL,   -- Computed TDH, NPSHa, Leq, Flange, Surge, Checks
  compliance_status TEXT NOT NULL DEFAULT 'PASS' CHECK (compliance_status IN ('PASS', 'WARN', 'FAIL')),
  created_by        TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  updated_by        TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (project_id, pump_tag)
);

-- 4. CALCULATION REVISIONS (Immutable Engineering Revision History / Audit Trail)
CREATE TABLE IF NOT EXISTS calculation_revisions (
  id              TEXT PRIMARY KEY,
  calculation_id  TEXT NOT NULL REFERENCES calculations(id) ON DELETE CASCADE,
  revision_label  TEXT NOT NULL,
  change_note     TEXT DEFAULT '',
  input_json      TEXT NOT NULL,
  result_json     TEXT NOT NULL,
  created_by      TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 5. AUDIT LOGS (Engineering QA & Compliance Traceability)
CREATE TABLE IF NOT EXISTS audit_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id   TEXT NOT NULL,
  detail_json TEXT DEFAULT '{}',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- INDEXES FOR FAST QUERIES
CREATE INDEX IF NOT EXISTS idx_projects_owner       ON projects(owner_id);
CREATE INDEX IF NOT EXISTS idx_calc_project         ON calculations(project_id);
CREATE INDEX IF NOT EXISTS idx_calc_tag             ON calculations(pump_tag);
CREATE INDEX IF NOT EXISTS idx_rev_calc_created     ON calculation_revisions(calculation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_entity         ON audit_logs(entity_type, entity_id);
