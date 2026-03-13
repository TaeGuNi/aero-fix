import type { ParkedResult } from "./parked-detector.js";
import type { HotLead } from "../domain/lead.js";
import type { FlightTrend } from "../domain/snapshot.js";
import { getDb } from "../storage/database.js";

// ─── Constants ───────────────────────────────────────

const MIN_AGE_YEARS = 18;
const MIN_PARKED_DAYS = 30;
const LONG_PARKED_DAYS = 180;
const MID_PARKED_DAYS = 90;
const RETIREMENT_AGE_YEARS = 20;
const MIN_REASONS_FOR_HOT = 2;
const SDR_MONTHS = 12;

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
	const db = await getDb();
	// SAFETY: SQL이 engine_type(TEXT)과 cnt(INTEGER COUNT)만 반환
	const rows = db
		.prepare(`
			SELECT engine_type, COUNT(*) as cnt FROM sdr_defect
			WHERE report_date >= date('now', '-' || ? || ' months')
			GROUP BY engine_type
		`)
		.all(months) as { engine_type: string; cnt: number }[];

	const cache = new Map<string, number>();
	for (const r of rows) {
		cache.set(r.engine_type.toUpperCase(), r.cnt);
	}
	return cache;
}

function getSdrCountFromCache(
	cache: Map<string, number>,
	engineType: string,
): number {
	const upper = engineType.toUpperCase();
	let total = 0;
	for (const [key, count] of cache) {
		if (key.includes(upper) || upper.includes(key)) {
			total += count;
		}
	}
	return total;
}

// ─── Lead Scoring (분할됨) ───────────────────────────

export async function scoreLeads(
	parkedResults: ParkedResult[],
	trends: Map<string, FlightTrend>,
): Promise<HotLead[]> {
	const currentYear = new Date().getFullYear();
	const sdrCache = await buildSdrCache();

	const leads = parkedResults.map((p) =>
		buildLead(p, currentYear, trends, sdrCache),
	);

	return leads.sort((a, b) => {
		if (a.isHotLead !== b.isHotLead) return a.isHotLead ? -1 : 1;
		return b.reasons.length - a.reasons.length;
	});
}

function buildLead(
	p: ParkedResult,
	currentYear: number,
	trends: Map<string, FlightTrend>,
	sdrCache: Map<string, number>,
): HotLead {
	const age = currentYear - p.yearMfr;
	const reasons = collectReasons(p, age, trends, sdrCache);
	const isHot = evaluateHotLead(p, age);

	const trend = trends.get(p.nNumber);
	const trendStatus = trend?.trend ?? "STABLE";
	const trendChange = trend?.changePercent ?? 0;
	const nearBoneyard = findNearestBoneyard(p.lastLat, p.lastLon);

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
		sdrDefectCount: getSdrCountFromCache(sdrCache, p.engineType),
		isHotLead: isHot && reasons.length >= MIN_REASONS_FOR_HOT,
		reasons,
		contactFound: false,
		emailSent: false,
		response: "NONE",
	};
}

function evaluateHotLead(p: ParkedResult, age: number): boolean {
	if (age < MIN_AGE_YEARS) return false;
	if (p.parkedDays < MIN_PARKED_DAYS) return false;
	if (!p.engineType.toUpperCase().includes("CFM56-7B")) return false;
	if (p.ownerCategory === "AIRLINE") return false;
	return true;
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

function findNearestBoneyard(
	lat: number | null,
	lon: number | null,
): string | null {
	if (lat == null || lon == null) return null;

	for (const by of BONEYARDS) {
		if (haversineKm(lat, lon, by.lat, by.lon) <= by.radiusKm) {
			return by.name;
		}
	}
	return null;
}

function haversineKm(
	lat1: number,
	lon1: number,
	lat2: number,
	lon2: number,
): number {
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
