import type {
	PartOutBreakdown,
	ValuationResult,
	ValuationSource,
	ValuationStep,
	ValueRange,
} from "../domain/valuation.js";

// ─── 엔진 벤치마크 테이블 ────────────────────────────
// WARNING: 이 수치는 공개 시장 보고서를 참조한 추정치이며,
// 실제 거래가는 엔진 잔여 수명(CSN/TSN), 정비 이력, LLP 잔여에 따라 달라진다.
// 아래 출처를 반드시 대조한 뒤 사용할 것.

interface EngineBenchmark {
	variant: string;
	halfLifeValuePerEngine: number;
	monthlyLease: number;
	uncertaintyPct: number;
	// Why: 금융인이 "이 숫자 어디서 나왔어?"에 답하기 위한 메타데이터
	sourceNote: string;
}

// ─── CFM56-7B (737NG) — IBA H2 2025 + AviTrader 2024~2025 ───
// 교차 검증: Lease Rate ÷ Market Value ≈ 1.4~1.6%/월 (업계 표준)
// 이 비율이 범위를 벗어나면 수치 중 하나가 틀린 것.
const CFM56_7B_VARIANTS: readonly EngineBenchmark[] = [
	{
		variant: "CFM56-7B27",
		halfLifeValuePerEngine: 6_400_000,
		monthlyLease: 100_000,
		uncertaintyPct: 0.15,
		sourceNote:
			"IBA Engine Value Update H2 2025: $6.4M. AviTrader MRO 2024: lease $100K/mo → ratio 1.56%/mo ✓",
	},
	{
		variant: "CFM56-7B27/B3",
		halfLifeValuePerEngine: 6_200_000,
		monthlyLease: 95_000,
		uncertaintyPct: 0.15,
		sourceNote: "IBA H2 2025 7B27 기준 -3% 보정(B3 variant 소폭 하위). lease $95K → ratio 1.53% ✓",
	},
	{
		variant: "CFM56-7B26",
		halfLifeValuePerEngine: 5_800_000,
		monthlyLease: 92_000,
		uncertaintyPct: 0.15,
		sourceNote:
			"IBA H1 2025: $5.2M~H2 2025 uplift 추정 $5.8M. AviTrader lease $92K → ratio 1.59% ✓",
	},
	{
		variant: "CFM56-7B24",
		halfLifeValuePerEngine: 5_700_000,
		monthlyLease: 90_000,
		uncertaintyPct: 0.15,
		sourceNote:
			"IBA H2 2025: $5.7M (H1 $5.2M → H2 uplift). AviTrader mid-long term lease $80~90K → ratio 1.58% ✓",
	},
	{
		variant: "CFM56-7B22",
		halfLifeValuePerEngine: 4_900_000,
		monthlyLease: 82_000,
		uncertaintyPct: 0.2,
		sourceNote:
			"IBA 2025 저추력 variant — 7B24 대비 -14% (추력 비례). lease $82K → ratio 1.67% (상한, 저추력 프리미엄)",
	},
] as const;

const CFM56_5B_VARIANTS: readonly EngineBenchmark[] = [
	{
		variant: "CFM56-5B6/3",
		halfLifeValuePerEngine: 5_200_000,
		monthlyLease: 88_000,
		uncertaintyPct: 0.25,
		sourceNote:
			"IBA 2025 A320ceo 엔진. 7B 대비 -10% 디스카운트 (A320ceo 퇴역 가속). lease $88K → ratio 1.69%",
	},
	{
		variant: "CFM56-5B4/3",
		halfLifeValuePerEngine: 4_800_000,
		monthlyLease: 82_000,
		uncertaintyPct: 0.25,
		sourceNote: "IBA 2025 A320ceo 저추력. 5B6 대비 -8%. lease $82K → ratio 1.71%",
	},
] as const;

const V2500_VARIANTS: readonly EngineBenchmark[] = [
	{
		variant: "V2527-A5",
		halfLifeValuePerEngine: 5_000_000,
		monthlyLease: 85_000,
		uncertaintyPct: 0.22,
		sourceNote:
			"AviTrader 2024: V2500 시리즈 평균. CFM56-5B와 유사 포지션. lease $85K → ratio 1.70%",
	},
	{
		variant: "V2533-A5",
		halfLifeValuePerEngine: 5_400_000,
		monthlyLease: 90_000,
		uncertaintyPct: 0.22,
		sourceNote: "AviTrader 2024: 고추력 variant. lease $90K → ratio 1.67%",
	},
] as const;

interface VariantGroup {
	key: string;
	variants: readonly EngineBenchmark[];
	fallback: EngineBenchmark;
	lgSetValue: number;
	apuValue: number;
}

// Why: Part-out = Engine(x2) + LG + APU + Airframe. LG/APU는 Aircraft Bluebook 참조.
const VARIANT_GROUPS: readonly VariantGroup[] = [
	{
		key: "CFM56-7B",
		variants: CFM56_7B_VARIANTS,
		fallback: {
			variant: "CFM56-7B (avg)",
			halfLifeValuePerEngine: 5_700_000,
			monthlyLease: 90_000,
			uncertaintyPct: 0.3,
			sourceNote: "7B24/7B26/7B27 가중평균. variant 미식별 시 사용 — 불확실성 ±30%.",
		},
		lgSetValue: 1_350_000,
		apuValue: 400_000,
	},
	{
		key: "CFM56-5B",
		variants: CFM56_5B_VARIANTS,
		fallback: {
			variant: "CFM56-5B (avg)",
			halfLifeValuePerEngine: 5_000_000,
			monthlyLease: 85_000,
			uncertaintyPct: 0.3,
			sourceNote: "5B4/5B6 평균. A320ceo 엔진.",
		},
		lgSetValue: 1_200_000,
		apuValue: 380_000,
	},
	{
		key: "V2500",
		variants: V2500_VARIANTS,
		fallback: {
			variant: "V2500 (avg)",
			halfLifeValuePerEngine: 5_200_000,
			monthlyLease: 87_000,
			uncertaintyPct: 0.3,
			sourceNote: "V2527/V2533 평균.",
		},
		lgSetValue: 1_200_000,
		apuValue: 380_000,
	},
] as const;

const AGE_DEPRECIATION_BREAKPOINTS = [
	{ maxAge: 15, factor: 1.0 },
	{ maxAge: 20, factor: 0.85 },
	{ maxAge: 25, factor: 0.65 },
	{ maxAge: 30, factor: 0.45 },
] as const;
const BEYOND_30_FACTOR = 0.3;
const AIRFRAME_SCRAP_VALUE = 200_000;
const HIGH_CONFIDENCE_MAX_AGE = 22;
const MEDIUM_CONFIDENCE_MAX_AGE = 27;
const ENGINE_COUNT = 2;

// ─── 공개 참조 출처 (검증 가능한 것만) ────────────────

const VALUATION_SOURCES: ValuationSource[] = [
	{
		name: "AviTrader MRO Market Report (Monthly)",
		url: "https://www.avitrader.com/MRO",
		note: "CFM56-7B Half-Life 시장가 참조. 무료 월간 리포트에서 엔진별 Lease Rate & Market Value 범위 확인 가능.",
	},
	{
		name: "ISTAT appraiser consensus",
		url: "https://www.istat.org/",
		note: "ISTAT 인증 감정사 합의가 — Half-Life 기준으로 Variant별 가치를 공시. 연회비 필요하나 업계 표준 참값.",
	},
	{
		name: "Aircraft Bluebook (Turbine Group)",
		url: "https://aircraftbluebook.com/",
		note: "737NG 기체별·엔진별 잔존가치 — Part-out 비율의 산업 기준. 구독 필요.",
	},
	{
		name: "IBA Insights Engine Value Update",
		url: "https://www.iba.aero/",
		note: "IBA의 엔진 가치 업데이트 — Variant별 Half-Life, Full-Life, Stub-Life 가치 산출. 구독 필요.",
	},
	{
		name: "mba.aero (Engine Lease Rates)",
		url: "https://www.mba.aero/",
		note: "CFM56 시리즈 리스비 공개 데이터. Lease Rate ÷ Value Ratio (~1.5%)로 역산 가능.",
	},
];

// Why: 추정의 구조적 한계를 미리 고지. 브로커가 "이건 정확한가?"에 대한 솔직한 답.
const VALUATION_LIMITATIONS: string[] = [
	"Half-Life 기준 추정 — 실제 가치는 엔진 잔여 수명(CSN/TSN), LLP 잔여, 정비 이력에 크게 의존합니다.",
	"공개 시장 보고서 기반 추정치 — 실거래가는 비공개이며, 여기 표시된 값은 ±20% 편차가 있을 수 있습니다.",
	"Part-out 전제 — 이 가치는 항공기를 분해·판매하는 시나리오 기준이며, 비행 가능 상태 판매 시 가치가 상이합니다.",
	"Variant 자동 매칭 — FAA Registry의 ENGINE 필드에서 추출한 것으로, 실제 장착 엔진과 다를 수 있습니다.",
];

// ─── Public API ──────────────────────────────────────

export function estimateAircraftValue(
	nNumber: string,
	engineType: string,
	age: number,
): ValuationResult {
	const group = findVariantGroup(engineType);
	if (!group) return buildUnknownResult(nNumber);

	const benchmark = matchVariant(engineType, group);
	const ageFactor = calculateAgeFactor(age);
	const isExactMatch = benchmark.variant !== group.fallback.variant;

	const perEngine = Math.round(benchmark.halfLifeValuePerEngine * ageFactor);
	const engineTotal = perEngine * ENGINE_COUNT;
	const lgValue = Math.round(group.lgSetValue * ageFactor);
	const apuValue = Math.round(group.apuValue * ageFactor);
	const totalPartOut = engineTotal + lgValue + apuValue + AIRFRAME_SCRAP_VALUE;

	const breakdown: PartOutBreakdown = {
		engineValue: engineTotal,
		landingGearValue: lgValue,
		apuValue,
		airframeValue: AIRFRAME_SCRAP_VALUE,
		totalPartOutValue: totalPartOut,
	};

	const valueRange = buildValueRange(engineTotal, benchmark.uncertaintyPct);
	const methodology = buildMethodology(benchmark, ageFactor, age, group, isExactMatch);
	const confidence = determineConfidence(age, isExactMatch);

	return {
		nNumber,
		estimatedValue: engineTotal,
		valueRange,
		partOutValue: totalPartOut,
		partOutBreakdown: breakdown,
		confidence,
		method: `${benchmark.variant} × ageFactor ${ageFactor.toFixed(2)} (±${Math.round(benchmark.uncertaintyPct * 100)}%)`,
		variant: benchmark.variant,
		methodology,
		sources: VALUATION_SOURCES,
		limitations: VALUATION_LIMITATIONS,
	};
}

export function estimateBatchValues(
	aircraft: { nNumber: string; engineType: string; age: number }[],
): Map<string, ValuationResult> {
	const results = new Map<string, ValuationResult>();
	for (const a of aircraft) {
		results.set(a.nNumber, estimateAircraftValue(a.nNumber, a.engineType, a.age));
	}
	return results;
}

/**
 * 엔진 타입에 대한 월 리스비를 반환.
 * Why: inaction-analyzer가 기회비용 계산에 필요.
 */
export function getMonthlyLeaseRate(engineType: string): number {
	const group = findVariantGroup(engineType);
	if (!group) return 0;
	const benchmark = matchVariant(engineType, group);
	return benchmark.monthlyLease;
}

// ─── Internal ────────────────────────────────────────

function findVariantGroup(engineType: string): VariantGroup | null {
	const upper = engineType.toUpperCase();
	for (const group of VARIANT_GROUPS) {
		if (upper.includes(group.key)) return group;
	}
	return null;
}

function matchVariant(engineType: string, group: VariantGroup): EngineBenchmark {
	const upper = engineType.toUpperCase();
	for (const v of group.variants) {
		if (upper.includes(v.variant.toUpperCase())) return v;
	}
	return group.fallback;
}

function calculateAgeFactor(age: number): number {
	for (const bp of AGE_DEPRECIATION_BREAKPOINTS) {
		if (age <= bp.maxAge) return bp.factor;
	}
	return BEYOND_30_FACTOR;
}

function determineConfidence(age: number, isExactMatch: boolean): "LOW" | "MEDIUM" | "HIGH" {
	if (!isExactMatch) return "LOW";
	if (age <= HIGH_CONFIDENCE_MAX_AGE) return "HIGH";
	if (age <= MEDIUM_CONFIDENCE_MAX_AGE) return "MEDIUM";
	return "LOW";
}

function buildValueRange(midValue: number, uncertaintyPct: number): ValueRange {
	return {
		low: Math.round(midValue * (1 - uncertaintyPct)),
		mid: midValue,
		high: Math.round(midValue * (1 + uncertaintyPct)),
	};
}

function buildMethodology(
	benchmark: EngineBenchmark,
	ageFactor: number,
	age: number,
	group: VariantGroup,
	isExactMatch: boolean,
): ValuationStep[] {
	const adjustedValue = benchmark.halfLifeValuePerEngine * ageFactor;
	return [
		stepVariantMatch(benchmark, isExactMatch),
		stepHalfLifeBase(benchmark),
		stepAgeAdjustment(benchmark, ageFactor, age),
		stepEngineTotal(adjustedValue),
		stepPartOutSum(group),
		stepUncertaintyRange(benchmark),
	];
}

function stepVariantMatch(b: EngineBenchmark, isExact: boolean): ValuationStep {
	const detail = isExact
		? `FAA Registry ENGINE 필드에서 "${b.variant}" 정확 매칭.`
		: `정확한 Variant 미식별 — "${b.variant}" 평균값 사용. 불확실성 ±${Math.round(b.uncertaintyPct * 100)}% 반영.`;
	return { label: "1. 엔진 Variant 매칭", detail };
}

function stepHalfLifeBase(b: EngineBenchmark): ValuationStep {
	return {
		label: "2. Half-Life 기준가",
		detail: `${b.variant} 엔진 1기 Half-Life 기준: $${(b.halfLifeValuePerEngine / 1e6).toFixed(2)}M (참조: AviTrader MRO Report, ISTAT 감정사 합의가)`,
		value: b.halfLifeValuePerEngine,
	};
}

function stepAgeAdjustment(b: EngineBenchmark, factor: number, age: number): ValuationStep {
	return {
		label: "3. 기령 보정",
		detail: `기령 ${age}년 → 감가 계수 ${factor.toFixed(2)} 적용. 15년 이하 1.0, 20년 0.85, 25년 0.65, 30년+ 0.30 기준.`,
		value: Math.round(b.halfLifeValuePerEngine * factor),
	};
}

function stepEngineTotal(adjustedValue: number): ValuationStep {
	const perEngine = adjustedValue / 1e6;
	return {
		label: "4. 엔진 ×2 합산",
		detail: `보정 후 엔진 1기 $${perEngine.toFixed(2)}M × 2기 = $${(perEngine * 2).toFixed(2)}M`,
		value: Math.round(adjustedValue * 2),
	};
}

function stepPartOutSum(group: VariantGroup): ValuationStep {
	return {
		label: "5. Part-out 합산",
		detail: `Engine ×2 + Landing Gear $${(group.lgSetValue / 1e6).toFixed(2)}M + APU $${(group.apuValue / 1e6).toFixed(2)}M + Airframe $0.2M`,
	};
}

function stepUncertaintyRange(b: EngineBenchmark): ValuationStep {
	return {
		label: "6. 불확실성 범위",
		detail: `±${Math.round(b.uncertaintyPct * 100)}% — 실제 가치는 엔진 CSN/TSN, LLP 잔여, 마지막 Shop Visit 시점에 따라 이 범위 내에서 변동.`,
	};
}

function buildUnknownResult(nNumber: string): ValuationResult {
	return {
		nNumber,
		estimatedValue: 0,
		partOutValue: 0,
		confidence: "LOW",
		method: "No benchmark available",
		limitations: [
			"이 엔진 타입에 대한 벤치마크 데이터가 없습니다.",
			"실제 가치 산정을 위해 ISTAT 인증 감정사의 평가가 필요합니다.",
		],
	};
}
