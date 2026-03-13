import { join } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod/v4";

const FAA_AD_BASE_URL = "https://drs.faa.gov/api/search";
const RAW_DIR = join(process.cwd(), "data", "raw");

// ─── Domain Types ────────────────────────────────────

export const AirworthinessDirectiveSchema = z.object({
	adNumber: z.string().describe("AD 번호 (예: 2024-15-07)"),
	effectiveDate: z.string().describe("발효일 (YYYY-MM-DD)"),
	subject: z.string().describe("AD 대상 설명"),
	applicability: z.string().describe("적용 대상 엔진/기종"),
	isEmergency: z.boolean().describe("긴급 AD 여부"),
});
export type AirworthinessDirective = z.infer<
	typeof AirworthinessDirectiveSchema
>;

// ─── Public API ──────────────────────────────────────

/**
 * FAA AD(Airworthiness Directive) 수집.
 *
 * FAA DRS(Document Retrieval System)은 공개 API가 불안정하므로,
 * 오프라인 CSV 파일 기반 수집도 지원한다.
 *
 * @param engineFilter — 관심 엔진 타입 (예: "CFM56")
 */
export async function fetchAirworthinessDirectives(
	engineFilter = "CFM56",
): Promise<AirworthinessDirective[]> {
	const localPath = findLocalAdFile();
	if (localPath) {
		console.log(`[FAA-AD] 로컬 CSV 사용: ${localPath}`);
		return parseAdCsv(localPath, engineFilter);
	}

	console.log(`[FAA-AD] FAA DRS에서 ${engineFilter} AD 조회...`);
	return fetchFromFaaDrs(engineFilter);
}

// ─── 로컬 CSV 파싱 ───────────────────────────────────

function findLocalAdFile(): string | null {
	if (!existsSync(RAW_DIR)) return null;
	const candidates = ["ad_list.csv", "airworthiness_directives.csv"];
	for (const name of candidates) {
		const path = join(RAW_DIR, name);
		if (existsSync(path)) return path;
	}
	return null;
}

function parseAdCsv(
	path: string,
	engineFilter: string,
): AirworthinessDirective[] {
	const lines = readFileSync(path, "utf-8").split("\n");
	if (lines.length < 2) return [];

	const header = lines[0].toLowerCase();
	const adNumIdx = findColumnIndex(header, ["ad_number", "ad number", "adnumber"]);
	const dateIdx = findColumnIndex(header, ["effective_date", "effective date", "date"]);
	const subjectIdx = findColumnIndex(header, ["subject", "title"]);
	const applicIdx = findColumnIndex(header, ["applicability", "applicable"]);
	const emergIdx = findColumnIndex(header, ["emergency", "is_emergency"]);

	const results: AirworthinessDirective[] = [];
	const upperFilter = engineFilter.toUpperCase();

	for (let i = 1; i < lines.length; i++) {
		const cols = lines[i].split(",").map((c) => c.trim());
		const applicability = cols[applicIdx] ?? "";

		if (!applicability.toUpperCase().includes(upperFilter)) continue;

		const raw = {
			adNumber: cols[adNumIdx] ?? "",
			effectiveDate: cols[dateIdx] ?? "",
			subject: cols[subjectIdx] ?? "",
			applicability,
			isEmergency: (cols[emergIdx] ?? "").toUpperCase() === "Y",
		};

		const validated = AirworthinessDirectiveSchema.safeParse(raw);
		if (validated.success) {
			results.push(validated.data);
		}
	}

	return results;
}

function findColumnIndex(header: string, candidates: string[]): number {
	const cols = header.split(",").map((c) => c.trim());
	for (const candidate of candidates) {
		const idx = cols.indexOf(candidate);
		if (idx >= 0) return idx;
	}
	return -1;
}

// ─── FAA DRS 온라인 조회 ─────────────────────────────

async function fetchFromFaaDrs(
	engineFilter: string,
): Promise<AirworthinessDirective[]> {
	try {
		const url = `${FAA_AD_BASE_URL}?engineModel=${encodeURIComponent(engineFilter)}&documentType=AD&format=json`;
		const resp = await fetch(url, {
			headers: { Accept: "application/json" },
			signal: AbortSignal.timeout(15000),
		});

		if (!resp.ok) {
			console.warn(`[FAA-AD] DRS API returned ${resp.status}, falling back to empty`);
			return [];
		}

		const raw = await resp.json();
		if (!Array.isArray(raw)) return [];

		return raw
			.map((item: unknown) => {
				if (!isAdResponse(item)) return null;
				return {
					adNumber: item.adNumber ?? "",
					effectiveDate: item.effectiveDate ?? "",
					subject: item.subject ?? "",
					applicability: item.applicability ?? "",
					isEmergency: item.isEmergency === true,
				};
			})
			.filter((ad): ad is AirworthinessDirective => ad !== null);
	} catch (err) {
		console.warn("[FAA-AD] DRS fetch failed:", err);
		return [];
	}
}

/** Type guard for FAA DRS response item */
function isAdResponse(
	x: unknown,
): x is {
	adNumber?: string;
	effectiveDate?: string;
	subject?: string;
	applicability?: string;
	isEmergency?: boolean;
} {
	return typeof x === "object" && x !== null && "adNumber" in x;
}

/** 특정 엔진의 활성 AD 건수 계산 */
export function countActiveAds(
	directives: AirworthinessDirective[],
	engineFilter: string,
): number {
	const upper = engineFilter.toUpperCase();
	return directives.filter((ad) =>
		ad.applicability.toUpperCase().includes(upper),
	).length;
}
