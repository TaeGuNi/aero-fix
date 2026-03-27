import { getPrisma } from "../storage/database.js";

// ─── Constants ───────────────────────────────────────

const AGE_RANGE_YEARS = 5;
const PEER_LIMIT = 200;
const PERCENTAGE_BASE = 100;

// ─── Types ───────────────────────────────────────────

export interface PeerComparison {
	cohortSize: number;
	cohortDescription: string;
	storedCount: number;
	parkedCount: number;
	activeCount: number;
	storedPercentage: number;
	headline: string;
}

// ─── Public API ──────────────────────────────────────

/**
 * 동종 항공기 코호트를 구성하고 현재 상태 분포를 비교.
 * Why: "같은 조건 57대 중 21개가 이미 STORED" → 금융인에게 행동 유도.
 */
export async function comparePeers(
	engineType: string,
	ownerCategory: string,
	age: number,
): Promise<PeerComparison> {
	const prisma = getPrisma();
	const minAge = Math.max(0, age - AGE_RANGE_YEARS);
	const maxAge = age + AGE_RANGE_YEARS;

	const peers = await prisma.aircraft.findMany({
		where: {
			engineType: { contains: extractEngineBase(engineType) },
			age: { gte: minAge, lte: maxAge },
		},
		select: { status: true },
		take: PEER_LIMIT,
	});

	return buildComparison(peers, ownerCategory, age, engineType);
}

/**
 * 배치로 여러 항공기의 Peer Comparison을 한 번에 생성.
 * Why: N건 개별 DB 쿼리를 방지 — 엔진 기준으로 1회 배치 조회 후 Map 캐시.
 */
export async function comparePeersBatch(
	targets: { nNumber: string; engineType: string; ownerCategory: string; age: number }[],
): Promise<Map<string, PeerComparison>> {
	const engineBases = new Set(targets.map((t) => extractEngineBase(t.engineType)));
	const peerCache = await buildPeerCache(engineBases);
	const results = new Map<string, PeerComparison>();

	for (const t of targets) {
		const base = extractEngineBase(t.engineType);
		const peers = peerCache.get(base) ?? [];
		const filtered = filterByAgeRange(peers, t.age);
		results.set(t.nNumber, buildComparison(filtered, t.ownerCategory, t.age, t.engineType));
	}

	return results;
}

// ─── Internal ────────────────────────────────────────

function extractEngineBase(engineType: string): string {
	// Why: "CFM56-7B24" → "CFM56-7B", "V2527-A5" → "V2527"
	const match = engineType.match(/^([\w]+-\w+)/);
	return match ? match[1] : engineType;
}

interface StatusRow {
	status: string;
	age?: number;
}

async function buildPeerCache(engineBases: Set<string>): Promise<Map<string, StatusRow[]>> {
	const prisma = getPrisma();
	const cache = new Map<string, StatusRow[]>();

	for (const base of engineBases) {
		const rows = await prisma.aircraft.findMany({
			where: { engineType: { contains: base } },
			select: { status: true, age: true },
			take: PEER_LIMIT,
		});
		cache.set(base, rows);
	}

	return cache;
}

function filterByAgeRange(peers: StatusRow[], age: number): StatusRow[] {
	const min = Math.max(0, age - AGE_RANGE_YEARS);
	const max = age + AGE_RANGE_YEARS;
	return peers.filter((p) => {
		const peerAge = p.age ?? 0;
		return peerAge >= min && peerAge <= max;
	});
}

function buildComparison(
	peers: StatusRow[],
	ownerCategory: string,
	age: number,
	engineType: string,
): PeerComparison {
	const cohortSize = peers.length;
	if (cohortSize === 0) return buildEmptyComparison(ownerCategory, age, engineType);

	const storedCount = peers.filter((p) => p.status === "STORED").length;
	const parkedCount = peers.filter((p) => p.status === "PARKED").length;
	const activeCount = cohortSize - storedCount - parkedCount;

	const storedPercentage = Math.round((storedCount / cohortSize) * PERCENTAGE_BASE);

	return {
		cohortSize,
		cohortDescription: `${engineType} / 기령 ${age}±${AGE_RANGE_YEARS}년`,
		storedCount,
		parkedCount,
		activeCount,
		storedPercentage,
		headline: buildHeadline(cohortSize, storedCount, storedPercentage),
	};
}

function buildEmptyComparison(
	ownerCategory: string,
	age: number,
	engineType: string,
): PeerComparison {
	return {
		cohortSize: 0,
		cohortDescription: `${engineType} / 기령 ${age}±${AGE_RANGE_YEARS}년`,
		storedCount: 0,
		parkedCount: 0,
		activeCount: 0,
		storedPercentage: 0,
		headline: "코호트 데이터 부족",
	};
}

function buildHeadline(cohortSize: number, storedCount: number, storedPct: number): string {
	if (storedPct >= 50) {
		return `⚠️ 동종 ${cohortSize}대 중 ${storedCount}대(${storedPct}%)가 이미 STORED — 시장이 움직이고 있다`;
	}
	if (storedPct >= 25) {
		return `📊 동종 ${cohortSize}대 중 ${storedCount}대(${storedPct}%) STORED — 경쟁자들이 행동 중`;
	}
	return `ℹ️ 동종 ${cohortSize}대 중 ${storedCount}대(${storedPct}%) STORED`;
}
