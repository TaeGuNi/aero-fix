import { z } from "zod/v4";

// ─── Part-out 컴포넌트별 가치 ────────────────────────

export const PartOutBreakdownSchema = z.object({
	engineValue: z.number().describe("엔진 2기 합산 (USD)"),
	landingGearValue: z.number().describe("랜딩기어 세트 (USD)"),
	apuValue: z.number().describe("APU (USD)"),
	airframeValue: z.number().describe("기체 잔존 (USD)"),
	totalPartOutValue: z.number().describe("Part-out 합계 (USD)"),
});
export type PartOutBreakdown = z.infer<typeof PartOutBreakdownSchema>;

// ─── 방법론 투명성 스키마 ────────────────────────────
// Why: 하드코딩된 "$5.8M"만으로는 설득력이 없다.
// 브로커는 "이 수치가 어디서 나왔는지" 반드시 물어본다.
// 각 계산 단계를 단계별로 분해하고, 출처와 한계를 명시한다.

export const ValuationStepSchema = z.object({
	label: z.string().describe("계산 단계 요약"),
	detail: z.string().describe("구체적 설명"),
	value: z.number().optional().describe("이 단계의 산출값 (USD)"),
});
export type ValuationStep = z.infer<typeof ValuationStepSchema>;

export const ValuationSourceSchema = z.object({
	name: z.string().describe("출처 이름"),
	url: z.string().optional().describe("출처 URL"),
	note: z.string().describe("이 출처에서 참조한 내용"),
});
export type ValuationSource = z.infer<typeof ValuationSourceSchema>;

export const ValueRangeSchema = z.object({
	low: z.number().describe("하한가 (USD)"),
	mid: z.number().describe("추정 중앙값 (USD)"),
	high: z.number().describe("상한가 (USD)"),
});
export type ValueRange = z.infer<typeof ValueRangeSchema>;

// ─── Valuation Result ────────────────────────────────

export const ValuationResultSchema = z.object({
	nNumber: z.string(),
	estimatedValue: z.number().describe("엔진 2기 중앙값 (USD)"),
	valueRange: ValueRangeSchema.optional().describe("가치 범위 (하한~상한)"),
	partOutValue: z.number().describe("Part-out 총액 중앙값 (USD)"),
	partOutBreakdown: PartOutBreakdownSchema.optional(),
	confidence: z.enum(["LOW", "MEDIUM", "HIGH"]),
	method: z.string().describe("산정 방법 요약"),
	variant: z.string().optional().describe("매칭된 엔진 세부 모델"),
	// 투명성 필드
	methodology: z.array(ValuationStepSchema).optional().describe("계산 과정 단계별 설명"),
	sources: z.array(ValuationSourceSchema).optional().describe("참조 출처 목록"),
	limitations: z.array(z.string()).optional().describe("추정의 한계와 주의사항"),
});
export type ValuationResult = z.infer<typeof ValuationResultSchema>;

// ─── 하위 호환 ───────────────────────────────────────

export const EngineVariantSchema = z.object({
	variant: z.string().describe("엔진 세부 모델 (예: CFM56-7B24)"),
	halfLifeValue: z.number().describe("Half-Life 시장가 (USD)"),
	monthlyLease: z.number().describe("월 리스비 (USD)"),
});
export type EngineVariant = z.infer<typeof EngineVariantSchema>;

export const ValuationBenchmarkSchema = z.object({
	aircraftType: z.string(),
	engineType: z.string(),
	newPrice: z.number(),
	annualDepreciation: z.number().min(0).max(1),
	partOutRatio: z.number().min(0).max(1),
});
export type ValuationBenchmark = z.infer<typeof ValuationBenchmarkSchema>;
