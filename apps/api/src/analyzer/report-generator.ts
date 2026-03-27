import type {
	DepreciationForecast,
	InactionCostBreakdown,
	UrgencyAssessment,
} from "../domain/inaction-cost.js";
import type { HotLead, WeeklyReport } from "../domain/lead.js";
import type { FlightTrend } from "../domain/snapshot.js";
import type { ValuationResult } from "../domain/valuation.js";
import { utcToday } from "../storage/repository.js";
import { estimateAircraftValue, getMonthlyLeaseRate } from "./estimate-value.js";
import {
	assessUrgency,
	buildDepreciationForecast,
	calculateInactionCost,
} from "./inaction-analyzer.js";
import { scoreLeads } from "./lead-scorer.js";
import { detectNewlyParked, detectParkedAircraft } from "./parked-detector.js";
import type { PeerComparison } from "./peer-comparator.js";
import { comparePeers } from "./peer-comparator.js";
import type { RetirementPrediction } from "./retirement-predictor.js";
import { predictRetirementRisk } from "./retirement-predictor.js";
import { analyzeAllTrends } from "./trend-analyzer.js";

// ─── Types ───────────────────────────────────────────

export interface EnrichedLead {
	lead: HotLead;
	valuation: ValuationResult;
	retirement: RetirementPrediction | null;
	inactionCost: InactionCostBreakdown | null;
	depreciationForecast: DepreciationForecast | null;
	urgency: UrgencyAssessment | null;
	peerComparison: PeerComparison | null;
}

export interface BrokerReport {
	reportDate: string;
	summary: ReportSummary;
	topLeads: EnrichedLead[];
	weeklyReport: WeeklyReport;
}

interface ReportSummary {
	totalTracked: number;
	totalParked: number;
	totalStored: number;
	hotLeadCount: number;
	newParkedThisWeek: number;
	topRetirementRisks: number;
	totalMonthlyBleeding: number;
	criticalUrgencyCount: number;
}

// ─── Public API ──────────────────────────────────────

/**
 * README §2 — "PDF 리포트와 콜드 이메일로 양쪽을 직접 매칭"
 * 브로커에게 보낼 수 있는 Enriched Lead 리포트 생성.
 * 각 Hot Lead에 Valuation(IBA 2025) + 퇴역 확률을 부착.
 */
export async function generateBrokerReport(engineFilter = "CFM56-7B"): Promise<BrokerReport> {
	const weeklyReport = await generateWeeklyReport(engineFilter);
	const retirements = await predictRetirementRisk(engineFilter);

	const retirementMap = buildRetirementMap(retirements);
	const currentYear = new Date().getFullYear();

	const topLeads: EnrichedLead[] = [];
	for (const lead of weeklyReport.hotLeads.slice(0, 50)) {
		topLeads.push(await enrichLead(lead, retirementMap, currentYear));
	}

	const imminentCount = retirements.filter(
		(r) => r.riskLevel === "IMMINENT" || r.riskLevel === "HIGH",
	).length;

	const totalMonthlyBleeding = sumMonthlyBleeding(topLeads);
	const criticalUrgencyCount = topLeads.filter((l) => l.urgency?.level === "CRITICAL").length;

	return {
		reportDate: utcToday(),
		summary: {
			totalTracked: weeklyReport.totalTracked,
			totalParked: weeklyReport.totalParked,
			totalStored: weeklyReport.hotLeads.filter((l) => l.status === "STORED").length,
			hotLeadCount: weeklyReport.hotLeadCount,
			newParkedThisWeek: weeklyReport.newParkedThisWeek,
			topRetirementRisks: imminentCount,
			totalMonthlyBleeding,
			criticalUrgencyCount,
		},
		topLeads,
		weeklyReport,
	};
}

/**
 * 주간 분석 리포트 생성 (기존 호환용).
 */
export async function generateWeeklyReport(engineFilter = "CFM56-7B"): Promise<WeeklyReport> {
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
		totalParked: parked.filter((p) => p.status === "PARKED" || p.status === "STORED").length,
		newParkedThisWeek: newlyParked.length,
		decliningThisWeek: declining.length,
		hotLeadCount: hotLeads.length,
		hotLeads,
	};
}

// ─── Internal ────────────────────────────────────────

async function enrichLead(
	lead: HotLead,
	retirementMap: Map<string, RetirementPrediction>,
	currentYear: number,
): Promise<EnrichedLead> {
	const valuation = estimateAircraftValue(
		lead.nNumber,
		lead.engineType,
		currentYear - lead.age + lead.age,
	);
	const retirement = retirementMap.get(lead.nNumber) ?? null;

	const isParked = lead.status === "PARKED" || lead.status === "STORED";
	const monthlyLease = getMonthlyLeaseRate(lead.engineType);

	const inactionCost =
		isParked && valuation.estimatedValue > 0
			? calculateInactionCost(lead.parkedDays, valuation.estimatedValue, monthlyLease)
			: null;

	const depreciationForecast =
		valuation.estimatedValue > 0 && valuation.variant
			? buildDepreciationForecast(valuation.variant, valuation.estimatedValue, monthlyLease)
			: null;

	const urgency =
		inactionCost && depreciationForecast
			? assessUrgency(inactionCost, depreciationForecast, lead.parkedDays)
			: null;

	const peerComparison = await comparePeers(lead.engineType, lead.ownerCategory, lead.age);

	return {
		lead,
		valuation,
		retirement,
		inactionCost,
		depreciationForecast,
		urgency,
		peerComparison,
	};
}

function buildTrendMap(trends: FlightTrend[]): Map<string, FlightTrend> {
	const map = new Map<string, FlightTrend>();
	for (const t of trends) {
		map.set(t.nNumber, t);
	}
	return map;
}

function buildRetirementMap(
	predictions: RetirementPrediction[],
): Map<string, RetirementPrediction> {
	const map = new Map<string, RetirementPrediction>();
	for (const p of predictions) {
		map.set(p.nNumber, p);
	}
	return map;
}

function sumMonthlyBleeding(leads: EnrichedLead[]): number {
	let total = 0;
	for (const l of leads) {
		if (l.inactionCost) total += l.inactionCost.totalPerMonth;
	}
	return total;
}
