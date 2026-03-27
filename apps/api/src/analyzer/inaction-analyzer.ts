import type {
	DepreciationForecast,
	ForecastPoint,
	InactionCostBreakdown,
	UrgencyAssessment,
	UrgencyLevel,
} from "../domain/inaction-cost.js";

// ─── 상수 ────────────────────────────────────────────
// Why: 매직 넘버를 제거하고, 수치의 출처를 명시한다.

// Storage costs — 출처: Aviation Parking Services market averages
const STORAGE_COST_DESERT_PER_MONTH = 15_000;
const STORAGE_COST_OTHER_PER_MONTH = 25_000;

// Insurance — 출처: Aviation Insurance market 0.2~0.3% of hull value/month
const INSURANCE_RATE_PER_MONTH = 0.002;

// Depreciation — 출처: IBA 2025, 엔진 연 6% 감가 (Half-Life 기준)
const ENGINE_ANNUAL_DEPRECIATION_RATE = 0.06;
const MONTHS_PER_YEAR = 12;

// GTF 위기 타임라인 — 출처: FlightGlobal, Pratt & Whitney Roadmap
const GTF_RESOLUTION_YEAR = 2027;
const POST_GTF_CORRECTION_PCT = 0.25;

// 긴급도 임계값
const CRITICAL_MONTHLY_BLEEDING = 250_000;
const HIGH_MONTHLY_BLEEDING = 150_000;
const CRITICAL_PARKED_DAYS = 365;
const HIGH_PARKED_DAYS = 180;

// ─── Public API ──────────────────────────────────────

export function calculateInactionCost(
	parkedDays: number,
	engineTotalValue: number,
	monthlyLease: number,
): InactionCostBreakdown {
	const storageCostPerMonth = STORAGE_COST_OTHER_PER_MONTH;
	const insuranceCostPerMonth = Math.round(engineTotalValue * INSURANCE_RATE_PER_MONTH);
	const depreciationPerMonth = Math.round(
		(engineTotalValue * ENGINE_ANNUAL_DEPRECIATION_RATE) / MONTHS_PER_YEAR,
	);
	const opportunityCostPerMonth = monthlyLease;

	const totalPerMonth =
		storageCostPerMonth + insuranceCostPerMonth + depreciationPerMonth + opportunityCostPerMonth;

	const parkedMonths = parkedDays / 30;
	const totalAccumulated = Math.round(totalPerMonth * parkedMonths);

	return {
		storageCostPerMonth,
		insuranceCostPerMonth,
		depreciationPerMonth,
		opportunityCostPerMonth,
		totalPerMonth,
		totalAccumulated,
		parkedDays,
	};
}

export function buildDepreciationForecast(
	variant: string,
	currentEngineValue: number,
	monthlyLease: number,
): DepreciationForecast {
	const currentYear = new Date().getFullYear();
	const points = generateForecastPoints(currentEngineValue, currentYear);
	const valueIn12Months = points.length >= 3 ? points[2].engineValue : currentEngineValue;
	const projectedLoss = currentEngineValue - valueIn12Months;

	return {
		variant,
		currentValue: currentEngineValue,
		forecastPoints: points,
		optimalSellWindow: `지금 ~ ${currentYear + 1} H1`,
		projectedLossIfWait12Months: projectedLoss,
	};
}

export function assessUrgency(
	inactionCost: InactionCostBreakdown,
	forecast: DepreciationForecast,
	parkedDays: number,
): UrgencyAssessment {
	const reasons: string[] = [];
	let level: UrgencyLevel = "LOW";

	if (inactionCost.totalPerMonth >= CRITICAL_MONTHLY_BLEEDING) {
		level = "CRITICAL";
		reasons.push(`월 $${formatK(inactionCost.totalPerMonth)} 출혈 중 (임계값 $250K 초과)`);
	} else if (inactionCost.totalPerMonth >= HIGH_MONTHLY_BLEEDING) {
		level = elevateLevel(level, "HIGH");
		reasons.push(`월 $${formatK(inactionCost.totalPerMonth)} 출혈 중`);
	}

	if (parkedDays >= CRITICAL_PARKED_DAYS) {
		level = elevateLevel(level, "CRITICAL");
		reasons.push(`${parkedDays}일 방치 — 1년 이상 무행동`);
	} else if (parkedDays >= HIGH_PARKED_DAYS) {
		level = elevateLevel(level, "HIGH");
		reasons.push(`${parkedDays}일 방치 — 6개월 이상`);
	}

	if (forecast.projectedLossIfWait12Months > 1_000_000) {
		level = elevateLevel(level, "HIGH");
		reasons.push(`12개월 대기 시 $${formatM(forecast.projectedLossIfWait12Months)} 추가 손실 예상`);
	}

	if (reasons.length === 0) {
		reasons.push("현재 긴급한 행동 유도 요인 없음");
	}

	const headline = buildHeadline(level, inactionCost, forecast);

	return {
		level,
		headline,
		monthlyBleeding: inactionCost.totalPerMonth,
		projectedLoss12Months: forecast.projectedLossIfWait12Months,
		reasons,
	};
}

// ─── Internal ────────────────────────────────────────

function generateForecastPoints(currentValue: number, currentYear: number): ForecastPoint[] {
	const halfYearDepreciation = ENGINE_ANNUAL_DEPRECIATION_RATE / 2;
	const points: ForecastPoint[] = [];

	// Why: 반기별 감가 + GTF 해소 이벤트를 반영
	const periods = [
		{ label: `${currentYear} H2`, factor: 1.0, event: "현재 — CFM56 고점" },
		{ label: `${currentYear + 1} H1`, factor: 1 - halfYearDepreciation, event: undefined },
		{
			label: `${currentYear + 1} H2`,
			factor: 1 - ENGINE_ANNUAL_DEPRECIATION_RATE,
			event: "GTF Block D 배치 확대",
		},
		{
			label: `${currentYear + 2} H1`,
			factor: (1 - ENGINE_ANNUAL_DEPRECIATION_RATE) * (1 - POST_GTF_CORRECTION_PCT * 0.5),
			event: "A320neo 정상화 시작 → CFM56 수요 하락",
		},
		{
			label: `${currentYear + 2} H2`,
			factor: (1 - ENGINE_ANNUAL_DEPRECIATION_RATE) * (1 - POST_GTF_CORRECTION_PCT),
			event: "시장 조정 완료",
		},
	];

	for (const p of periods) {
		points.push({
			period: p.label,
			engineValue: Math.round(currentValue * p.factor),
			event: p.event,
		});
	}

	return points;
}

function buildHeadline(
	level: UrgencyLevel,
	cost: InactionCostBreakdown,
	forecast: DepreciationForecast,
): string {
	if (level === "CRITICAL") {
		return `🚨 매월 $${formatK(cost.totalPerMonth)} 출혈 중. ${cost.parkedDays}일 방치로 $${formatM(cost.totalAccumulated)} 이미 소진.`;
	}
	if (level === "HIGH") {
		return `⚠️ 매월 $${formatK(cost.totalPerMonth)} 손실. 12개월 대기 시 $${formatM(forecast.projectedLossIfWait12Months)} 추가 손실 예상.`;
	}
	if (level === "MODERATE") {
		return `📊 월 $${formatK(cost.totalPerMonth)} 비용 발생 중. 매각 검토 권장.`;
	}
	return `ℹ️ 현재 긴급도 낮음. 시장 모니터링 유지.`;
}

const URGENCY_RANK: Record<UrgencyLevel, number> = {
	LOW: 0,
	MODERATE: 1,
	HIGH: 2,
	CRITICAL: 3,
};

function elevateLevel(current: UrgencyLevel, candidate: UrgencyLevel): UrgencyLevel {
	return URGENCY_RANK[candidate] > URGENCY_RANK[current] ? candidate : current;
}

function formatK(value: number): string {
	return `${Math.round(value / 1000)}K`;
}

function formatM(value: number): string {
	return `${(value / 1_000_000).toFixed(1)}M`;
}
