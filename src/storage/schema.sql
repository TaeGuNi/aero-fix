-- AeroFix MVP — SQLite Schema

-- FAA Registry 기반 항공기 마스터
CREATE TABLE IF NOT EXISTS aircraft (
    n_number       TEXT PRIMARY KEY,
    icao24         TEXT,
    aircraft_type  TEXT NOT NULL,
    engine_type    TEXT NOT NULL,
    year_mfr       INTEGER,
    owner_name     TEXT,
    owner_category TEXT DEFAULT 'UNKNOWN',
    owner_city     TEXT,
    owner_state    TEXT,
    owner_country  TEXT,
    status         TEXT DEFAULT 'UNKNOWN',
    parked_days    INTEGER DEFAULT 0,
    last_seen_lat  REAL,
    last_seen_lon  REAL,
    last_seen_date TEXT,
    last_updated   TEXT NOT NULL
);

-- 주간 ADS-B 스냅샷 히스토리
CREATE TABLE IF NOT EXISTS weekly_snapshot (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    n_number       TEXT NOT NULL,
    snapshot_date  TEXT NOT NULL,
    last_seen      TEXT,
    last_lat       REAL,
    last_lon       REAL,
    flight_count   INTEGER DEFAULT 0,
    on_ground      INTEGER DEFAULT 0,
    UNIQUE(n_number, snapshot_date),
    FOREIGN KEY (n_number) REFERENCES aircraft(n_number)
);

-- SDR 결함 기록 (기종/엔진 단위)
CREATE TABLE IF NOT EXISTS sdr_defect (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    engine_type    TEXT NOT NULL,
    report_date    TEXT,
    defect_desc    TEXT,
    part_name      TEXT,
    aircraft_type  TEXT,
    UNIQUE(engine_type, report_date, defect_desc, part_name)
);

-- Hot Lead 영업 추적
CREATE TABLE IF NOT EXISTS hot_lead (
    n_number        TEXT PRIMARY KEY,
    is_hot_lead     INTEGER DEFAULT 0,
    reasons         TEXT,
    contact_found   INTEGER DEFAULT 0,
    contact_email   TEXT,
    contact_name    TEXT,
    email_sent      INTEGER DEFAULT 0,
    email_sent_date TEXT,
    response        TEXT DEFAULT 'NONE',
    notes           TEXT,
    FOREIGN KEY (n_number) REFERENCES aircraft(n_number)
);

-- 인덱스
CREATE INDEX IF NOT EXISTS idx_aircraft_engine ON aircraft(engine_type);
CREATE INDEX IF NOT EXISTS idx_aircraft_status ON aircraft(status);
CREATE INDEX IF NOT EXISTS idx_aircraft_owner ON aircraft(owner_category);
CREATE INDEX IF NOT EXISTS idx_snapshot_nnum ON weekly_snapshot(n_number);
CREATE INDEX IF NOT EXISTS idx_snapshot_date ON weekly_snapshot(snapshot_date);
CREATE INDEX IF NOT EXISTS idx_sdr_engine ON sdr_defect(engine_type);
