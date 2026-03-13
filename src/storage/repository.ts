import type { Aircraft } from "../domain/aircraft.js";
import type { WeeklySnapshot } from "../domain/snapshot.js";
import { getDb } from "./database.js";

// ─── Row → Domain 매핑 ───────────────────────────────

interface AircraftRow {
	n_number: string;
	icao24: string | null;
	aircraft_type: string;
	engine_type: string;
	year_mfr: number;
	owner_name: string;
	owner_category: string;
	owner_city: string | null;
	owner_state: string | null;
	status: string;
	parked_days: number;
	last_seen_lat: number | null;
	last_seen_lon: number | null;
	last_seen_date: string | null;
	last_updated: string;
	is_hot_lead?: number | null;
	reasons?: string | null;
	contact_found?: number | null;
	email_sent?: number | null;
	response?: string | null;
}

interface SnapshotRow {
	n_number: string;
	snapshot_date: string;
	last_seen: string | null;
	last_lat: number | null;
	last_lon: number | null;
	flight_count: number;
	on_ground: number;
}

function rowToAircraft(r: AircraftRow): Aircraft {
	const currentYear = new Date().getFullYear();
	return {
		nNumber: r.n_number,
		icao24: r.icao24 ?? undefined,
		aircraftType: r.aircraft_type,
		engineType: r.engine_type,
		yearMfr: r.year_mfr,
		age: currentYear - r.year_mfr,
		ownerName: r.owner_name,
		// SAFETY: owner_category는 DB INSERT 시 OwnerCategoryEnum 값만 저장됨
		ownerCategory: r.owner_category as Aircraft["ownerCategory"],
		ownerCity: r.owner_city ?? undefined,
		ownerState: r.owner_state ?? undefined,
		// SAFETY: status는 DB INSERT 시 AircraftStatusEnum 값만 저장됨
		status: r.status as Aircraft["status"],
		parkedDays: r.parked_days,
		lastSeenLat: r.last_seen_lat ?? undefined,
		lastSeenLon: r.last_seen_lon ?? undefined,
		lastSeenDate: r.last_seen_date ?? undefined,
		lastUpdated: r.last_updated,
	};
}

function rowToSnapshot(r: SnapshotRow): WeeklySnapshot {
	return {
		nNumber: r.n_number,
		snapshotDate: r.snapshot_date,
		lastSeen: r.last_seen ?? undefined,
		lastLat: r.last_lat ?? undefined,
		lastLon: r.last_lon ?? undefined,
		flightCount: r.flight_count,
		onGround: Boolean(r.on_ground),
	};
}

// ─── UTC 날짜 유틸 ────────────────────────────────────

export function utcNow(): string {
	return new Date().toISOString();
}

export function utcToday(): string {
	return new Date().toISOString().split("T")[0];
}

// ─── Aircraft CRUD ────────────────────────────────────

export async function upsertAircraft(aircraft: Aircraft): Promise<void> {
	const db = await getDb();
	db.prepare(`
		INSERT INTO aircraft (n_number, icao24, aircraft_type, engine_type, year_mfr,
			owner_name, owner_category, owner_city, owner_state,
			status, parked_days, last_seen_lat, last_seen_lon, last_seen_date, last_updated)
		VALUES (@nNumber, @icao24, @aircraftType, @engineType, @yearMfr,
			@ownerName, @ownerCategory, @ownerCity, @ownerState,
			@status, @parkedDays, @lastSeenLat, @lastSeenLon, @lastSeenDate, @lastUpdated)
		ON CONFLICT(n_number) DO UPDATE SET
			icao24 = excluded.icao24,
			aircraft_type = excluded.aircraft_type,
			engine_type = excluded.engine_type,
			owner_name = excluded.owner_name,
			owner_category = excluded.owner_category,
			owner_city = excluded.owner_city,
			owner_state = excluded.owner_state,
			status = excluded.status,
			parked_days = excluded.parked_days,
			last_seen_lat = excluded.last_seen_lat,
			last_seen_lon = excluded.last_seen_lon,
			last_seen_date = excluded.last_seen_date,
			last_updated = excluded.last_updated
	`).run({
		nNumber: aircraft.nNumber,
		icao24: aircraft.icao24 ?? null,
		aircraftType: aircraft.aircraftType,
		engineType: aircraft.engineType,
		yearMfr: aircraft.yearMfr,
		ownerName: aircraft.ownerName,
		ownerCategory: aircraft.ownerCategory,
		ownerCity: aircraft.ownerCity ?? null,
		ownerState: aircraft.ownerState ?? null,
		status: aircraft.status,
		parkedDays: aircraft.parkedDays,
		lastSeenLat: aircraft.lastSeenLat ?? null,
		lastSeenLon: aircraft.lastSeenLon ?? null,
		lastSeenDate: aircraft.lastSeenDate ?? null,
		lastUpdated: aircraft.lastUpdated,
	});
}

export async function upsertAircraftBatch(
	aircraftList: Aircraft[],
): Promise<void> {
	const db = await getDb();
	const tx = db.transaction(() => {
		for (const a of aircraftList) {
			db.prepare(`
				INSERT INTO aircraft (n_number, icao24, aircraft_type, engine_type, year_mfr,
					owner_name, owner_category, owner_city, owner_state,
					status, parked_days, last_seen_lat, last_seen_lon, last_seen_date, last_updated)
				VALUES (@nNumber, @icao24, @aircraftType, @engineType, @yearMfr,
					@ownerName, @ownerCategory, @ownerCity, @ownerState,
					@status, @parkedDays, @lastSeenLat, @lastSeenLon, @lastSeenDate, @lastUpdated)
				ON CONFLICT(n_number) DO UPDATE SET
					icao24 = excluded.icao24, aircraft_type = excluded.aircraft_type,
					engine_type = excluded.engine_type, owner_name = excluded.owner_name,
					owner_category = excluded.owner_category, owner_city = excluded.owner_city,
					owner_state = excluded.owner_state, status = excluded.status,
					parked_days = excluded.parked_days, last_seen_lat = excluded.last_seen_lat,
					last_seen_lon = excluded.last_seen_lon, last_seen_date = excluded.last_seen_date,
					last_updated = excluded.last_updated
			`).run({
				nNumber: a.nNumber,
				icao24: a.icao24 ?? null,
				aircraftType: a.aircraftType,
				engineType: a.engineType,
				yearMfr: a.yearMfr,
				ownerName: a.ownerName,
				ownerCategory: a.ownerCategory,
				ownerCity: a.ownerCity ?? null,
				ownerState: a.ownerState ?? null,
				status: a.status,
				parkedDays: a.parkedDays,
				lastSeenLat: a.lastSeenLat ?? null,
				lastSeenLon: a.lastSeenLon ?? null,
				lastSeenDate: a.lastSeenDate ?? null,
				lastUpdated: a.lastUpdated,
			});
		}
	});
	tx();
	db.save();
}

export async function getAircraftByEngine(
	engineType: string,
): Promise<Aircraft[]> {
	const db = await getDb();
	const rows = db
		.prepare("SELECT * FROM aircraft WHERE engine_type LIKE ?")
		.all(`%${engineType}%`) as AircraftRow[];
	return rows.map(rowToAircraft);
}

export async function getAircraftByStatus(
	status: string,
): Promise<Aircraft[]> {
	const db = await getDb();
	const rows = db
		.prepare("SELECT * FROM aircraft WHERE status = ?")
		.all(status) as AircraftRow[];
	return rows.map(rowToAircraft);
}

export async function getAllAircraft(): Promise<Aircraft[]> {
	const db = await getDb();
	const rows = db
		.prepare("SELECT * FROM aircraft")
		.all() as AircraftRow[];
	return rows.map(rowToAircraft);
}

// ─── Aircraft 필터 쿼리 ──────────────────────────────

export interface AircraftFilterParams {
	engineType?: string;
	status?: string;
	minAge?: number;
	minParkedDays?: number;
	ownerCategory?: string;
	hotOnly?: boolean;
	limit?: number;
}

export async function findAircraftWithLeads(
	filters: AircraftFilterParams,
): Promise<AircraftRow[]> {
	const db = await getDb();
	const conditions: string[] = [];
	const params: unknown[] = [];

	if (filters.engineType) {
		conditions.push("a.engine_type LIKE ?");
		params.push(`%${filters.engineType}%`);
	}
	if (filters.status) {
		conditions.push("a.status = ?");
		params.push(filters.status);
	}
	if (filters.minAge && filters.minAge > 0) {
		const maxYear = new Date().getFullYear() - filters.minAge;
		conditions.push("a.year_mfr <= ?");
		params.push(maxYear);
	}
	if (filters.minParkedDays && filters.minParkedDays > 0) {
		conditions.push("a.parked_days >= ?");
		params.push(filters.minParkedDays);
	}
	if (filters.ownerCategory) {
		conditions.push("a.owner_category = ?");
		params.push(filters.ownerCategory);
	}
	if (filters.hotOnly) {
		conditions.push("hl.is_hot_lead = 1");
	}

	const whereClause =
		conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
	const limit = filters.limit ?? 500;

	const query = `
		SELECT
			a.n_number, a.icao24, a.aircraft_type, a.engine_type,
			a.year_mfr, a.owner_name, a.owner_category,
			a.owner_city, a.owner_state,
			a.status, a.parked_days,
			a.last_seen_lat, a.last_seen_lon, a.last_seen_date,
			hl.is_hot_lead, hl.reasons, hl.contact_found,
			hl.email_sent, hl.response
		FROM aircraft a
		LEFT JOIN hot_lead hl ON a.n_number = hl.n_number
		${whereClause}
		ORDER BY a.parked_days DESC
		LIMIT ?
	`;

	return db.prepare(query).all(...params, limit) as AircraftRow[];
}

export async function getDashboardStats(): Promise<{
	totalAircraft: number;
	totalCfm56: number;
	parkedCount: number;
	reducingCount: number;
	hotLeadCount: number;
}> {
	const db = await getDb();

	// SAFETY: SQL 집계 결과가 단일 행(number 반환)을 보장
	const row = db
		.prepare(
			`
		SELECT
			COALESCE(COUNT(*), 0) as total,
			COALESCE(SUM(CASE WHEN engine_type LIKE '%CFM56-7B%' THEN 1 ELSE 0 END), 0) as cfm56,
			COALESCE(SUM(CASE WHEN status IN ('PARKED', 'STORED') THEN 1 ELSE 0 END), 0) as parked,
			COALESCE(SUM(CASE WHEN status = 'REDUCING' THEN 1 ELSE 0 END), 0) as reducing
		FROM aircraft
	`,
		)
		.get() as {
		total: number;
		cfm56: number;
		parked: number;
		reducing: number;
	};

	// SAFETY: SQL COUNT 집계가 단일 정수값 반환
	const hotRow = db
		.prepare(
			"SELECT COALESCE(COUNT(*), 0) as cnt FROM hot_lead WHERE is_hot_lead = 1",
		)
		.get() as { cnt: number };

	return {
		totalAircraft: row?.total ?? 0,
		totalCfm56: row?.cfm56 ?? 0,
		parkedCount: row?.parked ?? 0,
		reducingCount: row?.reducing ?? 0,
		hotLeadCount: hotRow?.cnt ?? 0,
	};
}

// ─── Weekly Snapshot CRUD ─────────────────────────────

export async function insertSnapshot(
	snapshot: WeeklySnapshot,
): Promise<void> {
	const db = await getDb();
	db.prepare(`
		INSERT OR REPLACE INTO weekly_snapshot
			(n_number, snapshot_date, last_seen, last_lat, last_lon, flight_count, on_ground)
		VALUES (@nNumber, @snapshotDate, @lastSeen, @lastLat, @lastLon, @flightCount, @onGround)
	`).run({
		nNumber: snapshot.nNumber,
		snapshotDate: snapshot.snapshotDate,
		lastSeen: snapshot.lastSeen ?? null,
		lastLat: snapshot.lastLat ?? null,
		lastLon: snapshot.lastLon ?? null,
		flightCount: snapshot.flightCount,
		onGround: snapshot.onGround ? 1 : 0,
	});
}

export async function insertSnapshotBatch(
	snapshots: WeeklySnapshot[],
): Promise<void> {
	const db = await getDb();
	const tx = db.transaction(() => {
		for (const s of snapshots) {
			db.prepare(`
				INSERT OR REPLACE INTO weekly_snapshot
					(n_number, snapshot_date, last_seen, last_lat, last_lon, flight_count, on_ground)
				VALUES (@nNumber, @snapshotDate, @lastSeen, @lastLat, @lastLon, @flightCount, @onGround)
			`).run({
				nNumber: s.nNumber,
				snapshotDate: s.snapshotDate,
				lastSeen: s.lastSeen ?? null,
				lastLat: s.lastLat ?? null,
				lastLon: s.lastLon ?? null,
				flightCount: s.flightCount,
				onGround: s.onGround ? 1 : 0,
			});
		}
	});
	tx();
	db.save();
}

export async function getSnapshots(
	nNumber: string,
	limit = 12,
): Promise<WeeklySnapshot[]> {
	const db = await getDb();
	const rows = db
		.prepare(
			"SELECT * FROM weekly_snapshot WHERE n_number = ? ORDER BY snapshot_date DESC LIMIT ?",
		)
		.all(nNumber, limit) as SnapshotRow[];
	return rows.map(rowToSnapshot);
}

export async function getLatestSnapshotDate(): Promise<string | null> {
	const db = await getDb();
	const row = db
		.prepare("SELECT MAX(snapshot_date) as max_date FROM weekly_snapshot")
		.get() as { max_date: string | null } | undefined;
	return row?.max_date ?? null;
}

// ─── SDR CRUD ─────────────────────────────────────────

export async function insertSdrDefect(defect: {
	engineType: string;
	reportDate: string;
	defectDesc: string;
	partName: string;
	aircraftType?: string;
}): Promise<void> {
	const db = await getDb();
	db.prepare(`
		INSERT OR IGNORE INTO sdr_defect (engine_type, report_date, defect_desc, part_name, aircraft_type)
		VALUES (@engineType, @reportDate, @defectDesc, @partName, @aircraftType)
	`).run({
		engineType: defect.engineType,
		reportDate: defect.reportDate,
		defectDesc: defect.defectDesc,
		partName: defect.partName,
		aircraftType: defect.aircraftType ?? null,
	});
}

export async function insertSdrDefectBatch(
	defects: {
		engineType: string;
		reportDate: string;
		defectDesc: string;
		partName: string;
		aircraftType?: string;
	}[],
): Promise<void> {
	const db = await getDb();
	const tx = db.transaction(() => {
		for (const d of defects) {
			db.prepare(`
				INSERT OR IGNORE INTO sdr_defect (engine_type, report_date, defect_desc, part_name, aircraft_type)
				VALUES (@engineType, @reportDate, @defectDesc, @partName, @aircraftType)
			`).run({
				engineType: d.engineType,
				reportDate: d.reportDate,
				defectDesc: d.defectDesc,
				partName: d.partName,
				aircraftType: d.aircraftType ?? null,
			});
		}
	});
	tx();
	db.save();
}

export async function getSdrCountByEngine(
	engineType: string,
	months = 12,
): Promise<number> {
	const db = await getDb();
	const row = db
		.prepare(`
			SELECT COUNT(*) as cnt FROM sdr_defect
			WHERE engine_type LIKE ?
			AND report_date >= date('now', '-' || ? || ' months')
		`)
		.get(`%${engineType}%`, months) as { cnt: number };
	return row?.cnt ?? 0;
}

export async function getIcao24Map(
	engineFilter: string,
): Promise<Map<string, string>> {
	const db = await getDb();
	const rows = db
		.prepare(
			"SELECT n_number, icao24 FROM aircraft WHERE engine_type LIKE ? AND icao24 IS NOT NULL AND icao24 != ''",
		)
		.all(`%${engineFilter}%`) as { n_number: string; icao24: string }[];

	const map = new Map<string, string>();
	for (const r of rows) {
		map.set(r.icao24, r.n_number);
	}
	return map;
}

// ─── 통계 (CLI용) ─────────────────────────────────────

export async function getStats(): Promise<{
	totalAircraft: number;
	totalCfm56: number;
	parkedCount: number;
	snapshotCount: number;
}> {
	const db = await getDb();

	const row = db
		.prepare(
			`
		SELECT
			COUNT(*) as total,
			SUM(CASE WHEN engine_type LIKE '%CFM56-7B%' THEN 1 ELSE 0 END) as cfm56,
			SUM(CASE WHEN status IN ('PARKED', 'STORED') THEN 1 ELSE 0 END) as parked
		FROM aircraft
	`,
		)
		.get() as { total: number; cfm56: number; parked: number };

	const snapRow = db
		.prepare("SELECT COUNT(*) as cnt FROM weekly_snapshot")
		.get() as { cnt: number };

	return {
		totalAircraft: row?.total ?? 0,
		totalCfm56: row?.cfm56 ?? 0,
		parkedCount: row?.parked ?? 0,
		snapshotCount: snapRow?.cnt ?? 0,
	};
}

// ─── Hot Lead 저장 ────────────────────────────────────

interface HotLeadInsert {
	nNumber: string;
	isHotLead: boolean;
	reasons: string[];
}

export async function upsertHotLeadBatch(
	leads: HotLeadInsert[],
): Promise<void> {
	const db = await getDb();

	const tx = db.transaction(() => {
		for (const lead of leads) {
			db.prepare(`
				INSERT INTO hot_lead (n_number, is_hot_lead, reasons)
				VALUES (@nNumber, @isHotLead, @reasons)
				ON CONFLICT(n_number) DO UPDATE SET
					is_hot_lead = excluded.is_hot_lead,
					reasons = excluded.reasons
			`).run({
				nNumber: lead.nNumber,
				isHotLead: lead.isHotLead ? 1 : 0,
				reasons: lead.reasons.join("; "),
			});
		}
	});
	tx();
	db.save();
}

// ─── Aircraft 상태 일괄 업데이트 ──────────────────────

interface AircraftStatusUpdate {
	nNumber: string;
	status: string;
	parkedDays: number;
	lastSeenLat?: number | null;
	lastSeenLon?: number | null;
}

export async function updateAircraftStatusBatch(
	updates: AircraftStatusUpdate[],
): Promise<void> {
	const db = await getDb();

	const tx = db.transaction(() => {
		for (const u of updates) {
			db.prepare(`
				UPDATE aircraft
				SET status = @status,
					parked_days = @parkedDays,
					last_seen_lat = COALESCE(@lastSeenLat, last_seen_lat),
					last_seen_lon = COALESCE(@lastSeenLon, last_seen_lon)
				WHERE n_number = @nNumber
			`).run({
				nNumber: u.nNumber,
				status: u.status,
				parkedDays: u.parkedDays,
				lastSeenLat: u.lastSeenLat ?? null,
				lastSeenLon: u.lastSeenLon ?? null,
			});
		}
	});
	tx();
	db.save();
}
