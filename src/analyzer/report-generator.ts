import {
	detectParkedAircraft,
	detectNewlyParked,
} from "./parked-detector.js";
import { analyzeAllTrends } from "./trend-analyzer.js";
import { scoreLeads } from "./lead-scorer.js";
import type { WeeklyReport } from "../domain/lead.js";
import type { FlightTrend } from "../domain/snapshot.js";
import { utcToday } from "../storage/repository.js";

/**
 * 주간 분석 리포트 생성.
 * README Section 5(Deal Score) + lead.ts의 WeeklyReportSchema 구현.
 */
export async function generateWeeklyReport(
	engineFilter = "CFM56-7B",
): Promise<WeeklyReport> {
	const parked = await detectParkedAircraft(engineFilter);
	const newlyParked = await detectNewlyParked();
	const trends = await analyzeAllTrends(engineFilter);

	const trendMap = buildTrendMap(trends);
	const leads = await scoreLeads(parked, trendMap);
	const hotLeads = leads.filter((l) => l.isHotLead);
	const declining = trends.filter((t) => t.trend === "DECLINING");

	return {
		reportDate: utcToday(),
		totalTracked: parked.length,
		totalParked: parked.filter(
			(p) => p.status === "PARKED" || p.status === "STORED",
		).length,
		newParkedThisWeek: newlyParked.length,
		decliningThisWeek: declining.length,
		hotLeadCount: hotLeads.length,
		hotLeads,
	};

}

function buildTrendMap(trends: FlightTrend[]): Map<string, FlightTrend> {
	const map = new Map<string, FlightTrend>();
	for (const t of trends) {
		map.set(t.nNumber, t);
	}
	return map;
}
