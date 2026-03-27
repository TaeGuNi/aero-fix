import type { HotLead } from "../domain/lead.js";
import type { FlightTrend } from "../domain/snapshot.js";
import { getPrisma } from "../storage/database.js";
import type { ParkedResult } from "./parked-detector.js";

// ─── Constants ───────────────────────────────────────

const MIN_AGE_YEARS = 18;
const MIN_PARKED_DAYS = 30;
const LONG_PARKED_DAYS = 180;
const MID_PARKED_DAYS = 90;
const RETIREMENT_AGE_YEARS = 20;
const SDR_MONTHS = 12;
const HOT_LEAD_THRESHOLD = 50;

const BONEYARDS = [
	{ name: "Victorville (KVCV)", lat: 34.5975, lon: -117.383, radiusKm: 50 },
	{ name: "Mojave (KMHV)", lat: 35.0594, lon: -118.152, radiusKm: 50 },
	{ name: "Marana / Pinal (KMZJ)", lat: 32.5107, lon: -111.328, radiusKm: 50 },
	{ name: "Roswell (KROW)", lat: 33.3016, lon: -104.531, radiusKm: 50 },
	{ name: "Tupelo (KTUP)", lat: 34.2681, lon: -88.7699, radiusKm: 50 },
	{ name: "Goodyear (KGYR)", lat: 33.4225, lon: -112.376, radiusKm: 50 },
	{ name: "Teruel (Spain)", lat: 40.4035, lon: -1.2193, radiusKm: 50 },
];

// ─── SDR Cache ───────────────────────────────────────

async function buildSdrCache(months = SDR_MONTHS): Promise<Map<string, number>> {
	const prisma = getPrisma();
	const cutoff = new Date();
	cutoff.setMonth(cutoff.getMonth() - months);
	const cutoffStr = cutoff.toISOString().split("T")[0];

	const defects = await prisma.sdrDefect.groupBy({
		by: ["engineType"],
		where: { reportDate: { gte: cutoffStr } },
		_count: { id: true },
	});

	const cache = new Map<string, number>();
	for (const d of defects) {
		cache.set(d.engineType.toUpperCase(), d._count.id);
	}
	return cache;
}

function getSdrCountFromCache(cache: Map<string, number>, engineType: string): number {
	const upper = engineType.toUpperCase();
	let total = 0;
	for (const [key, count] of cache) {
		if (key.includes(upper) || upper.includes(key)) {
			total += count;
		}
	}
	return total;
}

// ─── Lead Scoring ────────────────────────────────────

export async function scoreLeads(
	parkedResults: ParkedResult[],
	trends: Map<string, FlightTrend>,
): Promise<HotLead[]> {
	const currentYear = new Date().getFullYear();
	const sdrCache = await buildSdrCache();

	const leads = parkedResults.map((p) => buildLead(p, currentYear, trends, sdrCache));

	return leads.sort((a, b) => b.dealScore - a.dealScore);
}

function buildLead(
	p: ParkedResult,
	currentYear: number,
	trends: Map<string, FlightTrend>,
	sdrCache: Map<string, number>,
): HotLead {
	const age = currentYear - p.yearMfr;
	const reasons = collectReasons(p, age, trends, sdrCache);

	const trend = trends.get(p.nNumber);
	const trendStatus = trend?.trend ?? "STABLE";
	const trendChange = trend?.changePercent ?? 0;
	const nearBoneyard = findNearestBoneyard(p.lastLat, p.lastLon);

	const sdrCount = getSdrCountFromCache(sdrCache, p.engineType);
	const dealScore = calculateDealScore(p, age, trendStatus, sdrCount, nearBoneyard);

	return {
		nNumber: p.nNumber,
		aircraftType: p.aircraftType,
		engineType: p.engineType,
		age,
		ownerName: p.ownerName,
		// SAFETY: ownerCategory는 parked-detector가 DB에서 검증된 값만 반환
		ownerCategory: p.ownerCategory as HotLead["ownerCategory"],
		// SAFETY: status는 parked-detector가 detectParkedAircraft에서 할당한 열거값
		status: p.status as HotLead["status"],
		parkedDays: p.parkedDays,
		lastLat: p.lastLat ?? undefined,
		lastLon: p.lastLon ?? undefined,
		nearBoneyard: nearBoneyard ?? undefined,
		flightTrend: trendStatus,
		trendChangePercent: trendChange,
		sdrDefectCount: sdrCount,
		dealScore,
		isHotLead: dealScore >= HOT_LEAD_THRESHOLD,
		reasons,
		contactFound: false,
		emailSent: false,
		response: "NONE",
	};
}

// ─── Deal Score (0~100) ──────────────────────────────
// Why: 브로커가 우선순위를 매길 수 있는 수치.
// 가중치: parked(30) + age(20) + owner(20) + SDR(15) + boneyard/trend(15)

const MAX_SCORE = 100;
const PARKED_SCORE_HIGH = 30;
const PARKED_SCORE_MID = 22;
const PARKED_SCORE_LOW = 12;
const AGE_SCORE_OLD = 20;
const AGE_SCORE_RETIREMENT = 15;
const AGE_SCORE_AGING = 8;
const SDR_THRESHOLD_HIGH = 20;
const SDR_THRESHOLD_MID = 10;
const BONEYARD_SCORE = 10;

function calculateDealScore(
	p: ParkedResult,
	age: number,
	trend: string,
	sdrCount: number,
	nearBoneyard: string | null,
): number {
	const score =
		scoreParkedDuration(p.parkedDays) +
		scoreAge(age) +
		scoreOwnerType(p.ownerCategory) +
		scoreSdrDefects(sdrCount) +
		scoreLocationAndTrend(nearBoneyard, trend);

	return Math.min(score, MAX_SCORE);
}

function scoreParkedDuration(parkedDays: number): number {
	if (parkedDays >= LONG_PARKED_DAYS) return PARKED_SCORE_HIGH;
	if (parkedDays >= MID_PARKED_DAYS) return PARKED_SCORE_MID;
	if (parkedDays >= MIN_PARKED_DAYS) return PARKED_SCORE_LOW;
	return 0;
}

function scoreAge(age: number): number {
	if (age >= RETIREMENT_AGE_YEARS + 5) return AGE_SCORE_OLD;
	if (age >= RETIREMENT_AGE_YEARS) return AGE_SCORE_RETIREMENT;
	if (age >= MIN_AGE_YEARS) return AGE_SCORE_AGING;
	return 0;
}

function scoreOwnerType(ownerCategory: string): number {
	if (ownerCategory === "TRUSTEE") return 20;
	if (ownerCategory === "FINANCE") return 18;
	if (ownerCategory === "LESSOR") return 12;
	if (ownerCategory === "AIRLINE") return 0;
	return 5;
}

function scoreSdrDefects(sdrCount: number): number {
	if (sdrCount >= SDR_THRESHOLD_HIGH) return 15;
	if (sdrCount >= SDR_THRESHOLD_MID) return 10;
	if (sdrCount > 0) return 5;
	return 0;
}

function scoreLocationAndTrend(nearBoneyard: string | null, trend: string): number {
	let score = 0;
	if (nearBoneyard) score += BONEYARD_SCORE;
	if (trend === "STOPPED") score += 10;
	else if (trend === "DECLINING") score += 5;
	return score;
}

function collectReasons(
	p: ParkedResult,
	age: number,
	trends: Map<string, FlightTrend>,
	sdrCache: Map<string, number>,
): string[] {
	const reasons: string[] = [];

	if (p.parkedDays >= LONG_PARKED_DAYS) reasons.push(`longParked:${p.parkedDays}`);
	else if (p.parkedDays >= MID_PARKED_DAYS) reasons.push(`parked:${p.parkedDays}`);
	else if (p.parkedDays >= MIN_PARKED_DAYS) reasons.push(`shortParked:${p.parkedDays}`);

	if (age >= RETIREMENT_AGE_YEARS) reasons.push(`ageRetirement:${age}`);
	else if (age >= MIN_AGE_YEARS) reasons.push(`age:${age}`);

	const nearBoneyard = findNearestBoneyard(p.lastLat, p.lastLon);
	if (nearBoneyard) reasons.push(`boneyardNear:${nearBoneyard}`);

	const trend = trends.get(p.nNumber);
	if (trend?.trend === "DECLINING") reasons.push(`declining:${trend.changePercent.toFixed(0)}`);
	if (trend?.trend === "STOPPED") reasons.push("stopped");

	if (p.ownerCategory === "LESSOR") reasons.push("lessor");
	if (p.ownerCategory === "TRUSTEE") reasons.push("trustee");
	if (p.ownerCategory === "FINANCE") reasons.push("finance");

	const sdrCount = getSdrCountFromCache(sdrCache, p.engineType);
	if (sdrCount > 0) reasons.push(`sdrDefects:${sdrCount}`);

	return reasons;
}

// ─── Geo Utilities ───────────────────────────────────

function findNearestBoneyard(lat: number | null, lon: number | null): string | null {
	if (lat == null || lon == null) return null;

	for (const by of BONEYARDS) {
		if (haversineKm(lat, lon, by.lat, by.lon) <= by.radiusKm) {
			return by.name;
		}
	}
	return null;
}

const EARTH_RADIUS_KM = 6371;

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
	const dLat = toRad(lat2 - lat1);
	const dLon = toRad(lon2 - lon1);
	const a =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
	return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function toRad(deg: number): number {
	return (deg * Math.PI) / 180;
}
