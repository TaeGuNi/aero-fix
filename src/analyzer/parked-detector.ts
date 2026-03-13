import { getDb } from "../storage/database.js";

// ─── Constants ───────────────────────────────────────
const PARKED_THRESHOLD_DAYS = 30;
const REDUCING_RATIO_THRESHOLD = 0.5;
const MIN_WEEKS_FOR_TREND = 4;


/**
 * 파크드 판정 기준:
 * - flight_count = 0이 연속 N주 이상
 * - 또는 last_seen이 N일 이상 경과
 *
 * @param engineFilter - 대상 엔진 타입 (기본 CFM56-7B). '%' 와일드카드 자동 적용.
 * @param parkedThresholdDays - STORED 판정 일수 (기본 90).
 */
export async function detectParkedAircraft(
	engineFilter = "CFM56-7B",
	parkedThresholdDays = 90,
): Promise<ParkedResult[]> {
	const db = await getDb();

	// SAFETY: SQL이 단일 집계값(TEXT|NULL)만 반환
	const latestDate = db
		.prepare("SELECT MAX(snapshot_date) as d FROM weekly_snapshot")
		.get() as { d: string | null };

	if (!latestDate?.d) return [];

	const rows = db
		.prepare(
			`
		SELECT
			a.n_number,
			a.aircraft_type,
			a.engine_type,
			a.year_mfr,
			a.owner_name,
			a.owner_category,
			a.last_seen_lat,
			a.last_seen_lon,
			ws.snapshot_date,
			ws.flight_count,
			ws.last_seen
		FROM aircraft a
		LEFT JOIN weekly_snapshot ws ON a.n_number = ws.n_number
		WHERE a.engine_type LIKE ?
		ORDER BY a.n_number, ws.snapshot_date DESC
	`,
		)
		// SAFETY: SQL 구조가 SnapshotRow 인터페이스와 1:1 매칭
		.all(`%${engineFilter}%`) as SnapshotRow[];

	// 항공기별로 그룹핑
	const grouped = new Map<string, SnapshotRow[]>();
	for (const row of rows) {
		const existing = grouped.get(row.n_number) ?? [];
		existing.push(row);
		grouped.set(row.n_number, existing);
	}

	const results: ParkedResult[] = [];

	for (const [nNumber, snapshots] of grouped) {
		if (snapshots.length === 0) continue;

		// 연속 0-flight 주 수 계산
		let consecutiveZero = 0;
		for (const snap of snapshots) {
			if (snap.flight_count === 0) {
				consecutiveZero++;
			} else {
				break;
			}
		}

		const parkedDays = consecutiveZero * 7;
		const latest = snapshots[0];

		let status: ParkedResult["status"] = "ACTIVE";
		if (parkedDays >= parkedThresholdDays) {
			status = "STORED";
		} else if (parkedDays >= PARKED_THRESHOLD_DAYS) {
			status = "PARKED";
		} else if (snapshots.length >= MIN_WEEKS_FOR_TREND) {
			const recent = snapshots.slice(0, 2);
			const older = snapshots.slice(2, MIN_WEEKS_FOR_TREND);
			const recentAvg =
				recent.reduce((sum, s) => sum + s.flight_count, 0) / recent.length;
			const olderAvg =
				older.reduce((sum, s) => sum + s.flight_count, 0) / older.length;

			if (olderAvg > 0 && recentAvg / olderAvg < REDUCING_RATIO_THRESHOLD) {
				status = "REDUCING";
			}
		}

		results.push({
			nNumber,
			aircraftType: latest.aircraft_type,
			engineType: latest.engine_type,
			yearMfr: latest.year_mfr,
			ownerName: latest.owner_name,
			ownerCategory: latest.owner_category,
			status,
			parkedDays,
			lastLat: latest.last_seen_lat,
			lastLon: latest.last_seen_lon,
			consecutiveZeroWeeks: consecutiveZero,
		});
	}

	return results;
}

/**
 * 신규 파크드 감지: 전주에는 Active였는데 이번 주에 flight_count = 0
 */
export async function detectNewlyParked(): Promise<string[]> {
	const db = await getDb();

	const rows = db
		.prepare(
			`
		SELECT ws1.n_number
		FROM weekly_snapshot ws1
		JOIN weekly_snapshot ws2
			ON ws1.n_number = ws2.n_number
			AND ws2.snapshot_date = (
				SELECT MAX(snapshot_date) FROM weekly_snapshot
				WHERE snapshot_date < ws1.snapshot_date
			)
		WHERE ws1.snapshot_date = (SELECT MAX(snapshot_date) FROM weekly_snapshot)
		AND ws1.flight_count = 0
		AND ws2.flight_count > 0
	`,
		)
		// SAFETY: SQL이 n_number(TEXT)만 반환
		.all() as { n_number: string }[];

	return rows.map((r) => r.n_number);
}

// ─── Types ───────────────────────────────────────────

export interface ParkedResult {
	nNumber: string;
	aircraftType: string;
	engineType: string;
	yearMfr: number;
	ownerName: string;
	ownerCategory: string;
	status: "ACTIVE" | "REDUCING" | "PARKED" | "STORED";
	parkedDays: number;
	lastLat: number | null;
	lastLon: number | null;
	consecutiveZeroWeeks: number;
}

interface SnapshotRow {
	n_number: string;
	aircraft_type: string;
	engine_type: string;
	year_mfr: number;
	owner_name: string;
	owner_category: string;
	last_seen_lat: number | null;
	last_seen_lon: number | null;
	snapshot_date: string;
	flight_count: number;
	last_seen: string | null;
}
