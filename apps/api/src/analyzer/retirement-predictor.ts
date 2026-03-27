import { getPrisma } from "../storage/database.js";

// ─── 퇴역 확률 모델 ──────────────────────────────────
// Why: README §7 — "AeroFix는 '곧 놀게 될 엔진'을 예측한다."
// 브로커가 할 수 없는 것: Fleet 기령 프로필 기반 퇴역 확률.
// 출처: Cirium Ascend Fleet Forecast 2024, IATA Fleet Lifecycle Data

// Why: 경험적 퇴역 확률 커브. 기령 20년 이전은 거의 퇴역하지 않고,
// 20~25년 사이에 급격히 증가, 30년 이상은 대부분 퇴역/Part-out.
const RETIREMENT_CURVE: readonly { readonly maxAge: number; readonly probability: number }[] = [
	{ maxAge: 15, probability: 0.02 },
	{ maxAge: 18, probability: 0.05 },
	{ maxAge: 20, probability: 0.12 },
	{ maxAge: 22, probability: 0.2 },
	{ maxAge: 25, probability: 0.4 },
	{ maxAge: 28, probability: 0.6 },
	{ maxAge: 30, probability: 0.75 },
] as const;
const BEYOND_30_PROBABILITY = 0.85;

// Why: 비행 감소는 퇴역의 선행 지표. 파크드 → 퇴역 전환 확률 보정.
const PARKED_BOOST = 0.15;
const DECLINING_BOOST = 0.1;
const TRUSTEE_BOOST = 0.08;
const BONEYARD_BOOST = 0.12;

export interface RetirementPrediction {
	nNumber: string;
	age: number;
	baseRetirementProbability: number;
	adjustedProbability: number;
	riskLevel: "LOW" | "MODERATE" | "HIGH" | "IMMINENT";
	factors: string[];
}

export async function predictRetirementRisk(
	engineFilter = "CFM56-7B",
): Promise<RetirementPrediction[]> {
	const prisma = getPrisma();
	const currentYear = new Date().getFullYear();

	const aircraft = await prisma.aircraft.findMany({
		where: { engineType: { contains: engineFilter } },
		select: {
			nNumber: true,
			yearMfr: true,
			status: true,
			parkedDays: true,
			ownerCategory: true,
			lastSeenLat: true,
			lastSeenLon: true,
		},
	});

	return aircraft.map((ac) => {
		const age = currentYear - ac.yearMfr;
		const baseProbability = lookupBaseProbability(age);
		const { adjusted, factors } = applyAdjustments(
			baseProbability,
			ac.status,
			ac.parkedDays,
			ac.ownerCategory,
			ac.lastSeenLat,
			ac.lastSeenLon,
		);

		return {
			nNumber: ac.nNumber,
			age,
			baseRetirementProbability: Math.round(baseProbability * 100) / 100,
			adjustedProbability: Math.round(adjusted * 100) / 100,
			riskLevel: classifyRisk(adjusted),
			factors,
		};
	});
}

function lookupBaseProbability(age: number): number {
	for (const point of RETIREMENT_CURVE) {
		if (age <= point.maxAge) return point.probability;
	}
	return BEYOND_30_PROBABILITY;
}

function applyAdjustments(
	baseProbability: number,
	status: string,
	parkedDays: number,
	ownerCategory: string,
	lat: number | null,
	lon: number | null,
): { adjusted: number; factors: string[] } {
	let adjusted = baseProbability;
	const factors: string[] = [];

	if (status === "PARKED" || status === "STORED" || parkedDays > 90) {
		adjusted += PARKED_BOOST;
		factors.push(`parked:${parkedDays}d`);
	}

	if (status === "REDUCING") {
		adjusted += DECLINING_BOOST;
		factors.push("declining_activity");
	}

	if (ownerCategory === "TRUSTEE" || ownerCategory === "FINANCE") {
		adjusted += TRUSTEE_BOOST;
		factors.push(`owner:${ownerCategory}`);
	}

	if (isNearBoneyard(lat, lon)) {
		adjusted += BONEYARD_BOOST;
		factors.push("near_boneyard");
	}

	return { adjusted: Math.min(adjusted, 0.99), factors };
}

function classifyRisk(probability: number): RetirementPrediction["riskLevel"] {
	if (probability >= 0.7) return "IMMINENT";
	if (probability >= 0.4) return "HIGH";
	if (probability >= 0.2) return "MODERATE";
	return "LOW";
}

// Why: Boneyard 판정은 lead-scorer.ts와 동일 로직. 중복 최소화를 위해
// 향후 공유 geo 모듈로 분리 가능.
const BONEYARDS = [
	{ lat: 34.5975, lon: -117.383, radiusKm: 50 },
	{ lat: 35.0594, lon: -118.152, radiusKm: 50 },
	{ lat: 32.5107, lon: -111.328, radiusKm: 50 },
	{ lat: 33.3016, lon: -104.531, radiusKm: 50 },
	{ lat: 34.2681, lon: -88.7699, radiusKm: 50 },
	{ lat: 33.4225, lon: -112.376, radiusKm: 50 },
	{ lat: 40.4035, lon: -1.2193, radiusKm: 50 },
] as const;

function isNearBoneyard(lat: number | null, lon: number | null): boolean {
	if (lat == null || lon == null) return false;
	return BONEYARDS.some((by) => haversineKm(lat, lon, by.lat, by.lon) <= by.radiusKm);
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
	const R = 6371;
	const dLat = toRad(lat2 - lat1);
	const dLon = toRad(lon2 - lon1);
	const a =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
	return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function toRad(deg: number): number {
	return (deg * Math.PI) / 180;
}
