PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY,
  patient_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS admissions (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id),
  admitted_on TEXT NOT NULL,
  discharged_on TEXT,
  status TEXT NOT NULL CHECK (status IN ('open', 'closed')),
  department TEXT NOT NULL DEFAULT '',
  ward TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (discharged_on IS NULL OR discharged_on >= admitted_on),
  CHECK ((status = 'open' AND discharged_on IS NULL) OR (status = 'closed' AND discharged_on IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_admissions_patient_dates ON admissions(patient_id, admitted_on, discharged_on);

CREATE TABLE IF NOT EXISTS medication_catalog (
  id TEXT PRIMARY KEY,
  name_ar TEXT NOT NULL DEFAULT '',
  name_en TEXT NOT NULL DEFAULT '',
  concentration TEXT NOT NULL DEFAULT '',
  dosage_form TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT
);

CREATE TABLE IF NOT EXISTS medication_courses (
  id TEXT PRIMARY KEY,
  admission_id TEXT NOT NULL REFERENCES admissions(id),
  medicine_id TEXT REFERENCES medication_catalog(id),
  name_ar_snapshot TEXT NOT NULL,
  name_en_snapshot TEXT NOT NULL DEFAULT '',
  dosage_form_snapshot TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_courses_admission ON medication_courses(admission_id);

CREATE TABLE IF NOT EXISTS medication_versions (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES medication_courses(id),
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  status TEXT NOT NULL CHECK (status IN ('active', 'paused', 'stopped')),
  concentration TEXT NOT NULL DEFAULT '',
  dose_per_administration REAL NOT NULL CHECK (dose_per_administration >= 0),
  administrations_per_day REAL NOT NULL CHECK (administrations_per_day >= 0),
  cost_per_unit REAL NOT NULL CHECK (cost_per_unit >= 0),
  reference_price_per_pack REAL CHECK (reference_price_per_pack IS NULL OR reference_price_per_pack >= 0),
  units_per_pack REAL CHECK (units_per_pack IS NULL OR units_per_pack > 0),
  dosage_unit TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE INDEX IF NOT EXISTS idx_medication_versions_timeline ON medication_versions(course_id, effective_from, effective_to);

CREATE TABLE IF NOT EXISTS admission_location_versions (
  id TEXT PRIMARY KEY,
  admission_id TEXT NOT NULL REFERENCES admissions(id),
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  department TEXT NOT NULL DEFAULT '',
  ward TEXT NOT NULL DEFAULT '',
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE INDEX IF NOT EXISTS idx_admission_location_timeline ON admission_location_versions(admission_id, effective_from, effective_to);

CREATE TABLE IF NOT EXISTS service_rate_versions (
  id TEXT PRIMARY KEY,
  admission_id TEXT NOT NULL REFERENCES admissions(id),
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  rate_percent REAL NOT NULL CHECK (rate_percent >= 0),
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE INDEX IF NOT EXISTS idx_service_rate_timeline ON service_rate_versions(admission_id, effective_from, effective_to);

CREATE TABLE IF NOT EXISTS treatment_events (
  id TEXT PRIMARY KEY,
  admission_id TEXT NOT NULL REFERENCES admissions(id),
  course_id TEXT REFERENCES medication_courses(id),
  event_type TEXT NOT NULL CHECK (event_type IN ('added', 'modified', 'paused', 'resumed', 'stopped', 'replaced', 'date_corrected', 'service_rate_changed', 'location_changed')),
  effective_date TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  summary TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_treatment_events_admission ON treatment_events(admission_id, effective_date, recorded_at);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  entity TEXT NOT NULL CHECK (entity IN ('patient', 'admission')),
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('patient_created', 'patient_updated', 'patient_deleted', 'patient_restored', 'admission_created', 'admission_discharged')),
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  summary TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_log_entity ON audit_log(entity, entity_id, recorded_at);

CREATE TABLE IF NOT EXISTS manager_credentials (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  device_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('manager', 'viewer')),
  pairing_token_hash TEXT,
  last_seen_at TEXT,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS sync_changes (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('upsert', 'delete')),
  payload_json TEXT NOT NULL,
  revision INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  device_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sync_changes_revision ON sync_changes(revision);

-- Database-level overlap guards. Application code still previews conflicts before save;
-- these triggers protect the source of truth if two devices submit concurrently.
CREATE TRIGGER IF NOT EXISTS trg_admissions_no_overlap_insert
BEFORE INSERT ON admissions
WHEN EXISTS (
  SELECT 1 FROM admissions a
  WHERE a.patient_id = NEW.patient_id
    AND NEW.admitted_on <= COALESCE(a.discharged_on, '9999-12-31')
    AND a.admitted_on <= COALESCE(NEW.discharged_on, '9999-12-31')
)
BEGIN SELECT RAISE(ABORT, 'admission_overlap'); END;

CREATE TRIGGER IF NOT EXISTS trg_admissions_no_overlap_update
BEFORE UPDATE OF patient_id, admitted_on, discharged_on ON admissions
WHEN EXISTS (
  SELECT 1 FROM admissions a
  WHERE a.id <> NEW.id AND a.patient_id = NEW.patient_id
    AND NEW.admitted_on <= COALESCE(a.discharged_on, '9999-12-31')
    AND a.admitted_on <= COALESCE(NEW.discharged_on, '9999-12-31')
)
BEGIN SELECT RAISE(ABORT, 'admission_overlap'); END;

CREATE TRIGGER IF NOT EXISTS trg_medication_versions_no_overlap_insert
BEFORE INSERT ON medication_versions
WHEN EXISTS (
  SELECT 1 FROM medication_versions v
  WHERE v.course_id = NEW.course_id
    AND NEW.effective_from <= COALESCE(v.effective_to, '9999-12-31')
    AND v.effective_from <= COALESCE(NEW.effective_to, '9999-12-31')
)
BEGIN SELECT RAISE(ABORT, 'medication_version_overlap'); END;

CREATE TRIGGER IF NOT EXISTS trg_medication_versions_no_overlap_update
BEFORE UPDATE OF course_id, effective_from, effective_to ON medication_versions
WHEN EXISTS (
  SELECT 1 FROM medication_versions v
  WHERE v.id <> NEW.id AND v.course_id = NEW.course_id
    AND NEW.effective_from <= COALESCE(v.effective_to, '9999-12-31')
    AND v.effective_from <= COALESCE(NEW.effective_to, '9999-12-31')
)
BEGIN SELECT RAISE(ABORT, 'medication_version_overlap'); END;

CREATE TRIGGER IF NOT EXISTS trg_service_rates_no_overlap_insert
BEFORE INSERT ON service_rate_versions
WHEN EXISTS (
  SELECT 1 FROM service_rate_versions r
  WHERE r.admission_id = NEW.admission_id
    AND NEW.effective_from <= COALESCE(r.effective_to, '9999-12-31')
    AND r.effective_from <= COALESCE(NEW.effective_to, '9999-12-31')
)
BEGIN SELECT RAISE(ABORT, 'service_rate_overlap'); END;

CREATE TRIGGER IF NOT EXISTS trg_service_rates_no_overlap_update
BEFORE UPDATE OF admission_id, effective_from, effective_to ON service_rate_versions
WHEN EXISTS (
  SELECT 1 FROM service_rate_versions r
  WHERE r.id <> NEW.id AND r.admission_id = NEW.admission_id
    AND NEW.effective_from <= COALESCE(r.effective_to, '9999-12-31')
    AND r.effective_from <= COALESCE(NEW.effective_to, '9999-12-31')
)
BEGIN SELECT RAISE(ABORT, 'service_rate_overlap'); END;


CREATE TRIGGER IF NOT EXISTS trg_admission_locations_no_overlap_insert
BEFORE INSERT ON admission_location_versions
WHEN EXISTS (
  SELECT 1 FROM admission_location_versions l
  WHERE l.admission_id = NEW.admission_id
    AND NEW.effective_from <= COALESCE(l.effective_to, '9999-12-31')
    AND l.effective_from <= COALESCE(NEW.effective_to, '9999-12-31')
)
BEGIN SELECT RAISE(ABORT, 'admission_location_overlap'); END;

CREATE TRIGGER IF NOT EXISTS trg_admission_locations_no_overlap_update
BEFORE UPDATE OF admission_id, effective_from, effective_to ON admission_location_versions
WHEN EXISTS (
  SELECT 1 FROM admission_location_versions l
  WHERE l.id <> NEW.id AND l.admission_id = NEW.admission_id
    AND NEW.effective_from <= COALESCE(l.effective_to, '9999-12-31')
    AND l.effective_from <= COALESCE(NEW.effective_to, '9999-12-31')
)
BEGIN SELECT RAISE(ABORT, 'admission_location_overlap'); END;
