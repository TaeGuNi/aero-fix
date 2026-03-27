import type { FlightTrend } from "../domain/snapshot.js";
import { getPrisma } from "../storage/database.js";

/**
 * 특정 항공기의 비행 추이를 분석한다.
 * 주간 flight_count를 시계열로 정렬하고, 4주 이동평균 대비 변화율을 산출.
 */
export async function analyzeFlightTrend(
	nNumber: string,
	weekCount = 12,
): Promise<FlightTrend | null> {
	const prisma = getPrisma();

	const rows = await prisma.weeklySnapshot.findMany({
		where: { nNumber },
		orderBy: { snapshotDate: "desc" },
		take: weekCount,
		select: { snapshotDate: true, flightCount: true },
	});

	if (rows.length < 2) return null;

	const weeks = rows.reverse().map((r) => ({
		date: r.snapshotDate,
		flightCount: r.flightCount,
	}));

	const currentWeekFlights = weeks[weeks.length - 1].flightCount;
	const recentFour = weeks.slice(-4);
	const fourWeekAvg = recentFour.reduce((sum, w) => sum + w.flightCount, 0) / recentFour.length;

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
 */
export async function analyzeAllTrends(engineFilter = "CFM56-7B"): Promise<FlightTrend[]> {
	const prisma = getPrisma();

	const aircraft = await prisma.aircraft.findMany({
		where: { engineType: { contains: engineFilter } },
		select: { nNumber: true },
	});

	const trends: FlightTrend[] = [];
	for (const { nNumber } of aircraft) {
		const trend = await analyzeFlightTrend(nNumber);
		if (trend) trends.push(trend);
	}

	return trends;
}

export async function getDecliningAircraft(): Promise<FlightTrend[]> {
	return (await analyzeAllTrends()).filter((t) => t.trend === "DECLINING");
}

export async function getStoppedAircraft(): Promise<FlightTrend[]> {
	return (await analyzeAllTrends()).filter((t) => t.trend === "STOPPED");
}
