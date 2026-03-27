import { z } from "zod/v4";

// ─── 주간 ADS-B 스냅샷 ───────────────────────────────
export const WeeklySnapshotSchema = z.object({
	nNumber: z.string(),
	snapshotDate: z.string().describe("수집 일자 (ISO 8601, 예: 2025-03-10)"),
	lastSeen: z.string().optional().describe("마지막 ADS-B 감지 시각"),
	lastLat: z.number().optional(),
	lastLon: z.number().optional(),
	flightCount: z.number().int().min(0).describe("해당 주의 비행 횟수"),
	onGround: z.boolean().describe("마지막 감지 시 지상 여부"),
	callsign: z.string().optional().describe("ADS-B callsign (예: KAL411)"),
	operatorIcao: z.string().optional().describe("ICAO 항공사 코드 (예: KAL)"),
});
export type WeeklySnapshot = z.infer<typeof WeeklySnapshotSchema>;

// ─── 비행 추이 (Analyzer 산출물) ─────────────────────
export const FlightTrendSchema = z.object({
	nNumber: z.string(),
	weeks: z.array(
		z.object({
			date: z.string(),
			flightCount: z.number().int(),
		}),
	),
	currentWeekFlights: z.number().int(),
	fourWeekAvg: z.number().describe("4주 이동평균"),
	changePercent: z.number().describe("현재 주 vs 4주 평균 변화율 (%)"),
	trend: z.enum(["STABLE", "DECLINING", "STOPPED"]),
});
export type FlightTrend = z.infer<typeof FlightTrendSchema>;
