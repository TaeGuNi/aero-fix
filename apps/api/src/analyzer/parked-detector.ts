import { getPrisma } from "../storage/database.js";

// ─── Constants ───────────────────────────────────────
const PARKED_THRESHOLD_DAYS = 30;
const STORED_THRESHOLD_DAYS = 90;
const REDUCING_RATIO_THRESHOLD = 0.5;
const MIN_WEEKS_FOR_TREND = 4;

// Why: 스냅샷이 1건뿐이고 flight_count=0이면 파크드/비행중 구분 불가.
// 이 경우 소유자 유형+기령으로 "파크드 가능성"을 추산하는 fallback.
const HEURISTIC_PARKED_MIN_AGE = 20;
const HEURISTIC_OWNER_CATEGORIES = new Set(["TRUSTEE", "FINANCE", "LESSOR", "MRO"]);

/**
 * 파크드 판정 기준 (2단계):
 * 1. 스냅샷 기반: flight_count=0 연속 N주 → PARKED/STORED
 * 2. Heuristic fallback: 스냅샷 부족 + flight=0 + 기령/소유자 조건 → PARKED
 */
export async function detectParkedAircraft(
	engineFilter = "CFM56-7B",
	parkedThresholdDays = STORED_THRESHOLD_DAYS,
): Promise<ParkedResult[]> {
	const prisma = getPrisma();
	const currentYear = new Date().getFullYear();

	const aircraft = await prisma.aircraft.findMany({
		where: { engineType: { contains: engineFilter } },
		include: {
			snapshots: { orderBy: { snapshotDate: "desc" } },
		},
	});

	const results: ParkedResult[] = [];

	for (const a of aircraft) {
		const result = classifyAircraft(a, parkedThresholdDays, currentYear);
		results.push(result);
	}

	return results;
}

function classifyAircraft(
	a: AircraftWithSnapshots,
	parkedThresholdDays: number,
	currentYear: number,
): ParkedResult {
	const age = currentYear - a.yearMfr;

	if (a.snapshots.length >= MIN_WEEKS_FOR_TREND) {
		return classifyBySnapshots(a, parkedThresholdDays);
	}

	if (a.snapshots.length > 0 && hasAllZeroFlights(a.snapshots)) {
		return classifyByHeuristic(a, age);
	}

	// Why: 스냅샷 자체가 없는 경우 (OpenSky에서 ICAO24 미매칭)
	if (a.snapshots.length === 0 && age >= HEURISTIC_PARKED_MIN_AGE) {
		return classifyByHeuristic(a, age);
	}

	return buildResult(a, "ACTIVE", 0, 0);
}

// ─── 스냅샷 기반 판정 (충분한 데이터) ────────────────
function classifyBySnapshots(a: AircraftWithSnapshots, parkedThresholdDays: number): ParkedResult {
	const consecutiveZero = countConsecutiveZeroFlights(a.snapshots);
	const parkedDays = consecutiveZero * 7;
	const status = determineSnapshotStatus(parkedDays, parkedThresholdDays, a.snapshots);
	return buildResult(a, status, parkedDays, consecutiveZero);
}

function determineSnapshotStatus(
	parkedDays: number,
	parkedThresholdDays: number,
	snapshots: { flightCount: number }[],
): ParkedResult["status"] {
	if (parkedDays >= parkedThresholdDays) return "STORED";
	if (parkedDays >= PARKED_THRESHOLD_DAYS) return "PARKED";

	if (snapshots.length >= MIN_WEEKS_FOR_TREND) {
		const recent = snapshots.slice(0, 2);
		const older = snapshots.slice(2, MIN_WEEKS_FOR_TREND);
		const recentAvg = recent.reduce((s, r) => s + r.flightCount, 0) / recent.length;
		const olderAvg = older.reduce((s, r) => s + r.flightCount, 0) / older.length;

		if (olderAvg > 0 && recentAvg / olderAvg < REDUCING_RATIO_THRESHOLD) {
			return "REDUCING";
		}
	}

	return "ACTIVE";
}

// ─── Heuristic fallback (스냅샷 부족) ────────────────
// Why: 스냅샷 1건(flight=0) + 기령 20년+ + TRUSTEE/FINANCE/LESSOR
// → "파크드 가능성 높음". 브로커에게 매물 후보로 제시할 만한 수준.
function classifyByHeuristic(a: AircraftWithSnapshots, age: number): ParkedResult {
	const isHighRiskOwner = HEURISTIC_OWNER_CATEGORIES.has(a.ownerCategory);
	const isOld = age >= HEURISTIC_PARKED_MIN_AGE;

	// Why: TRUSTEE/FINANCE + 20y+ = 가장 높은 파크드 가능성.
	// 신탁사 명의 + 노후 = 거의 확실하게 퇴역 대기 또는 Part-out 대기.
	if ((a.ownerCategory === "TRUSTEE" || a.ownerCategory === "FINANCE") && isOld) {
		return buildResult(a, "STORED", STORED_THRESHOLD_DAYS, 0);
	}

	if (isHighRiskOwner && isOld) {
		return buildResult(a, "PARKED", STORED_THRESHOLD_DAYS, 0);
	}

	if (isOld && a.status === "RETIRED") {
		return buildResult(a, "STORED", STORED_THRESHOLD_DAYS, 0);
	}

	if (isHighRiskOwner) {
		return buildResult(a, "PARKED", PARKED_THRESHOLD_DAYS, 0);
	}

	return buildResult(a, "ACTIVE", 0, 0);
}

// ─── Utility ─────────────────────────────────────────

function countConsecutiveZeroFlights(snapshots: { flightCount: number }[]): number {
	let count = 0;
	for (const snap of snapshots) {
		if (snap.flightCount === 0) count++;
		else break;
	}
	return count;
}

function hasAllZeroFlights(snapshots: { flightCount: number }[]): boolean {
	return snapshots.every((s) => s.flightCount === 0);
}

function buildResult(
	a: AircraftWithSnapshots,
	status: ParkedResult["status"],
	parkedDays: number,
	consecutiveZeroWeeks: number,
): ParkedResult {
	return {
		nNumber: a.nNumber,
		aircraftType: a.aircraftType,
		engineType: a.engineType,
		yearMfr: a.yearMfr,
		ownerName: a.ownerName,
		ownerCategory: a.ownerCategory,
		status,
		parkedDays,
		lastLat: a.lastSeenLat,
		lastLon: a.lastSeenLon,
		consecutiveZeroWeeks,
	};
}

/**
 * 신규 파크드 감지: 전주에는 Active였는데 이번 주에 flight_count = 0
 */
export async function detectNewlyParked(): Promise<string[]> {
	const prisma = getPrisma();

	const latestSnapshot = await prisma.weeklySnapshot.findFirst({
		orderBy: { snapshotDate: "desc" },
		select: { snapshotDate: true },
	});
	if (!latestSnapshot) return [];

	const previousSnapshot = await prisma.weeklySnapshot.findFirst({
		where: { snapshotDate: { lt: latestSnapshot.snapshotDate } },
		orderBy: { snapshotDate: "desc" },
		select: { snapshotDate: true },
	});
	if (!previousSnapshot) return [];

	const latestZero = await prisma.weeklySnapshot.findMany({
		where: {
			snapshotDate: latestSnapshot.snapshotDate,
			flightCount: 0,
		},
		select: { nNumber: true },
	});

	const previousActive = await prisma.weeklySnapshot.findMany({
		where: {
			snapshotDate: previousSnapshot.snapshotDate,
			flightCount: { gt: 0 },
		},
		select: { nNumber: true },
	});

	const previousSet = new Set(previousActive.map((r) => r.nNumber));
	return latestZero.filter((r) => previousSet.has(r.nNumber)).map((r) => r.nNumber);
}

// ─── Types ───────────────────────────────────────────

interface AircraftWithSnapshots {
	nNumber: string;
	aircraftType: string;
	engineType: string;
	yearMfr: number;
	ownerName: string;
	ownerCategory: string;
	status: string;
	lastSeenLat: number | null;
	lastSeenLon: number | null;
	snapshots: { flightCount: number; snapshotDate: string }[];
}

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
