import { getDb } from "../storage/database.js";
import type { FlightTrend } from "../domain/snapshot.js";

/**
 * 특정 항공기의 비행 추이를 분석한다.
 * 주간 flight_count를 시계열로 정렬하고, 4주 이동평균 대비 변화율을 산출.
 */
export async function analyzeFlightTrend(nNumber: string, weekCount = 12): Promise<FlightTrend | null> {
	const db = await getDb();

	// SAFETY: SQL이 snapshot_date(TEXT)과 flight_count(INTEGER)만 반환
	const rows = db.prepare(`
		SELECT snapshot_date, flight_count
		FROM weekly_snapshot
		WHERE n_number = ?
		ORDER BY snapshot_date DESC
		LIMIT ?
	`).all(nNumber, weekCount) as { snapshot_date: string; flight_count: number }[];

	if (rows.length < 2) return null;

	const weeks = rows.reverse().map((r) => ({
		date: r.snapshot_date,
		flightCount: r.flight_count,
	}));

	const currentWeekFlights = weeks[weeks.length - 1].flightCount;

	// 4주 이동평균
	const recentFour = weeks.slice(-4);
	const fourWeekAvg =
		recentFour.reduce((sum, w) => sum + w.flightCount, 0) / recentFour.length;

	// 변화율: 현재 주 vs 4주 평균
	const changePercent =
		fourWeekAvg > 0
			? ((currentWeekFlights - fourWeekAvg) / fourWeekAvg) * 100
			: currentWeekFlights > 0
				? 100
				: 0;

	let trend: "STABLE" | "DECLINING" | "STOPPED" = "STABLE";
	if (currentWeekFlights === 0 && fourWeekAvg === 0) {
		trend = "STOPPED";
	} else if (changePercent <= -50) {
		trend = "DECLINING";
	}

	return {
		nNumber,
		weeks,
		currentWeekFlights,
		fourWeekAvg: Math.round(fourWeekAvg * 100) / 100,
		changePercent: Math.round(changePercent * 100) / 100,
		trend,
	};
}

/**
 * 전체 대상 항공기의 비행 추이를 일괄 분석한다.
 * @param engineFilter - 대상 엔진 타입 (기본 CFM56-7B).
 */
export async function analyzeAllTrends(engineFilter = "CFM56-7B"): Promise<FlightTrend[]> {
	const db = await getDb();

	// SAFETY: SQL이 n_number(TEXT)만 반환
	const nNumbers = db.prepare(`
		SELECT DISTINCT n_number FROM aircraft
		WHERE engine_type LIKE ?
	`).all(`%${engineFilter}%`) as { n_number: string }[];

	const trends: FlightTrend[] = [];
	for (const { n_number } of nNumbers) {
		const trend = await analyzeFlightTrend(n_number);
		if (trend) trends.push(trend);
	}

	return trends;
}

/**
 * 비행 감소 중인 항공기만 필터
 */
export async function getDecliningAircraft(): Promise<FlightTrend[]> {
	return (await analyzeAllTrends()).filter((t) => t.trend === "DECLINING");
}

/**
 * 운항 중단된 항공기만 필터
 */
export async function getStoppedAircraft(): Promise<FlightTrend[]> {
	return (await analyzeAllTrends()).filter((t) => t.trend === "STOPPED");
}
