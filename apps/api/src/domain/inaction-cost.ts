import { z } from "zod/v4";

// ─── 무행동 비용 (Cost of Inaction) ──────────────────

export const InactionCostBreakdownSchema = z.object({
	storageCostPerMonth: z.number().describe("보관비 USD/월 (사막 $15K, 그 외 $25K)"),
	insuranceCostPerMonth: z.number().describe("보험료 USD/월 (기체가치 × 0.2%/월)"),
	depreciationPerMonth: z.number().describe("감가상각 USD/월 (엔진 연 6% 기준)"),
	opportunityCostPerMonth: z.number().describe("기회비용 USD/월 (리스비 기준 상실수익)"),
	totalPerMonth: z.number().describe("월간 총 출혈 USD"),
	totalAccumulated: z.number().describe("파크드 기간 누적 총 출혈 USD"),
	parkedDays: z.number().describe("파크드 일수"),
});
export type InactionCostBreakdown = z.infer<typeof InactionCostBreakdownSchema>;

// ─── 감가 타임라인 (Depreciation Forecast) ───────────

export const ForecastPointSchema = z.object({
	period: z.string().describe("기간 라벨 (예: '2025 H2', '2026 H1')"),
	engineValue: z.number().describe("엔진 2기 추정가 USD"),
	event: z.string().optional().describe("시장 이벤트 (예: 'GTF Block D 해소 시작')"),
});
export type ForecastPoint = z.infer<typeof ForecastPointSchema>;

export const DepreciationForecastSchema = z.object({
	variant: z.string(),
	currentValue: z.number(),
	forecastPoints: z.array(ForecastPointSchema),
	optimalSellWindow: z.string().describe("매각 최적 시점 (예: '지금 ~ 2026 H1')"),
	projectedLossIfWait12Months: z.number().describe("12개월 대기 시 예상 손실 USD"),
});
export type DepreciationForecast = z.infer<typeof DepreciationForecastSchema>;

// ─── 종합 긴급도 ─────────────────────────────────────

export const UrgencyLevelSchema = z.enum(["CRITICAL", "HIGH", "MODERATE", "LOW"]);
export type UrgencyLevel = z.infer<typeof UrgencyLevelSchema>;

export const UrgencyAssessmentSchema = z.object({
	level: UrgencyLevelSchema,
	headline: z.string().describe("한 줄 긴급 메시지"),
	monthlyBleeding: z.number().describe("월간 출혈 USD"),
	projectedLoss12Months: z.number().describe("12개월 내 예상 손실"),
	reasons: z.array(z.string()).describe("긴급도 판단 근거"),
});
export type UrgencyAssessment = z.infer<typeof UrgencyAssessmentSchema>;
