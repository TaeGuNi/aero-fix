import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod/v4";
import type { Aircraft, OwnerCategory } from "../domain/aircraft.js";
import { AircraftSchema } from "../domain/aircraft.js";
import { utcNow } from "../storage/repository.js";

const FAA_DOWNLOAD_URL = "https://registry.faa.gov/database/ReleasableAircraft.zip";
const RAW_DIR = join(process.cwd(), "data", "raw");

// ─── 소유자 분류 사전 (완전 매칭 우선) ─────────────────

/** 완전 매칭 사전 — 오분류 제거 */
const EXACT_OWNER_MAP: ReadonlyMap<string, OwnerCategory> = new Map([
	["SOUTHWEST AIRLINES CO", "AIRLINE"],
	["UNITED AIR LINES INC", "AIRLINE"],
	["DELTA AIR LINES INC", "AIRLINE"],
	["AMERICAN AIRLINES INC", "AIRLINE"],
	["ALASKA AIRLINES INC", "AIRLINE"],
	["JETBLUE AIRWAYS CORPORATION", "AIRLINE"],
	["SPIRIT AIRLINES INC", "AIRLINE"],
	["FRONTIER AIRLINES INC", "AIRLINE"],
	["HAWAIIAN AIRLINES INC", "AIRLINE"],
	["ALLEGIANT AIR LLC", "AIRLINE"],
	["SUN COUNTRY INC", "AIRLINE"],
	["BREEZE AVIATION GROUP INC", "AIRLINE"],
	["AVELO AIRLINES INC", "AIRLINE"],
	["AERCAP HOLDINGS NV", "LESSOR"],
	["AVOLON AEROSPACE LEASING LTD", "LESSOR"],
	["AIR LEASE CORPORATION", "LESSOR"],
	["BOC AVIATION LTD", "LESSOR"],
	["AVIATION CAPITAL GROUP LLC", "LESSOR"],
	["GA TELESIS LLC", "MRO"],
	["HEICO CORPORATION", "MRO"],
]);

/** 부분 매칭 키워드 — 완전 매칭 실패 시 fallback */
const KEYWORD_RULES: ReadonlyArray<{
	keywords: string[];
	category: OwnerCategory;
}> = [
	{
		keywords: [
			"TRUST",
			"TRUSTEE",
			"WILMINGTON",
			"WELLS FARGO",
			"BANK OF UTAH",
			"U.S. BANK",
			"US BANK",
			"CHATHAM",
			"NATIONAL WESTERN",
			"CITIZENS BANK",
			"UMB BANK",
			"COMMERCE BANK",
			"DEUTSCHE BANK",
			"BNY MELLON",
			"STATE STREET",
		],
		category: "TRUSTEE",
	},
	{
		keywords: [
			"SOUTHWEST AIRLINES",
			"UNITED AIR",
			"DELTA AIR",
			"AMERICAN AIRLINES",
			"ALASKA AIR",
			"JETBLUE",
			"SPIRIT AIR",
			"FRONTIER AIR",
			"HAWAIIAN AIR",
			"ALLEGIANT",
			"SUN COUNTRY",
			"BREEZE",
			"AVELO",
		],
		category: "AIRLINE",
	},
	{
		keywords: [
			"AERCAP",
			"AVOLON",
			"SMBC",
			"AIR LEASE",
			"GECAS",
			"BOC AVIATION",
			"CASTLELAKE",
			"CARLYLE",
			"AIRCASTLE",
			"DAE CAPITAL",
			"ORIX AVIATION",
			"AVIATION CAPITAL",
			"MACQUARIE",
			"JACKSON SQUARE",
		],
		category: "LESSOR",
	},
	{
		keywords: ["FINANCIAL", "INVESTMENT", "FUND"],
		category: "FINANCE",
	},
	{
		keywords: ["GA TELESIS", "HEICO", "AAR CORP", "ST AEROSPACE", "HAECO", "PEMCO"],
		category: "MRO",
	},
	{ keywords: ["GOVERNMENT", "DEPT OF"], category: "GOVERNMENT" },
];

// ─── Public API ──────────────────────────────────────

/** FAA Registry ZIP을 다운로드 → 파싱 → Aircraft 배열 반환 */
export async function fetchFAARegistry(): Promise<Aircraft[]> {
	console.log("[FAA] Downloading Registry ZIP...");
	await downloadAndExtractZip();

	const masterPath = findFile(RAW_DIR, "MASTER.txt");
	if (!masterPath) throw new Error("MASTER.txt not found in extracted ZIP");

	const acftRefPath = findFile(RAW_DIR, "ACFTREF.txt");
	const acftRefMap = acftRefPath ? parseRefFile(acftRefPath) : new Map();

	const enginePath = findFile(RAW_DIR, "ENGINE.txt");
	const engineMap = enginePath ? parseRefFile(enginePath) : new Map();

	const aircraftList = parseMaster(masterPath, acftRefMap, engineMap);
	console.log(`[FAA] Parsed ${aircraftList.length} aircraft records`);
	return aircraftList;
}

// ─── 다운로드 & 해제 ─────────────────────────────────

/** FIX #6: ReadableStream → 파일 직접 스트리밍. 메모리 80MB → ~16KB 버퍼 */
async function downloadAndExtractZip(): Promise<void> {
	if (!existsSync(RAW_DIR)) mkdirSync(RAW_DIR, { recursive: true });

	const zipPath = join(RAW_DIR, "ReleasableAircraft.zip");
	const resp = await fetch(FAA_DOWNLOAD_URL);
	if (!resp.ok) {
		throw new Error(`FAA download failed: ${resp.status} ${resp.statusText}`);
	}
	if (!resp.body) {
		throw new Error("FAA response has no body stream");
	}

	const nodeStream = Readable.fromWeb(resp.body as import("stream/web").ReadableStream);
	await pipeline(nodeStream, createWriteStream(zipPath));

	console.log("[FAA] Download complete, extracting...");
	const { execSync } = await import("node:child_process");
	execSync(`unzip -o "${zipPath}" -d "${RAW_DIR}"`, { stdio: "pipe" });
}

// ─── 파일 탐색 ───────────────────────────────────────

function findFile(dir: string, filename: string): string | null {
	const entries = readdirSync(dir, { recursive: true, withFileTypes: false });
	for (const entry of entries) {
		if (String(entry).endsWith(filename)) {
			return join(dir, String(entry));
		}
	}
	return null;
}

// ─── CSV 파싱 유틸 ───────────────────────────────────

/** 따옴표 이스케이프 안전 CSV 파서 */
function parseCsvLine(line: string): string[] {
	const fields: string[] = [];
	let current = "";
	let inQuotes = false;

	for (let i = 0; i < line.length; i++) {
		const ch = line[i];
		if (ch === '"') {
			inQuotes = !inQuotes;
		} else if (ch === "," && !inQuotes) {
			fields.push(current.trim());
			current = "";
		} else {
			current += ch;
		}
	}
	fields.push(current.trim());
	return fields;
}

// ─── 참조 파일 파싱 (ACFTREF.txt / ENGINE.txt) ──────

/** CODE → "MFR MODEL" 매핑 (ACFTREF, ENGINE 공용) */
function parseRefFile(path: string): Map<string, string> {
	const map = new Map<string, string>();
	const lines = readFileSync(path, "utf-8").split("\n");

	for (let i = 1; i < lines.length; i++) {
		const cols = parseCsvLine(lines[i]);
		if (cols.length < 3 || !cols[0]) continue;
		map.set(cols[0], `${cols[1]} ${cols[2]}`.trim());
	}
	return map;
}

// ─── MASTER.txt 파싱 ─────────────────────────────────

function parseMaster(
	path: string,
	acftRef: Map<string, string>,
	engineRef: Map<string, string>,
): Aircraft[] {
	const lines = readFileSync(path, "utf-8").split("\n");
	const results: Aircraft[] = [];
	const now = utcNow();
	const currentYear = new Date().getFullYear();
	let parseErrors = 0;

	for (let i = 1; i < lines.length; i++) {
		const aircraft = parseOneLine(lines[i], acftRef, engineRef, currentYear, now);
		if (!aircraft) continue;

		const validated = AircraftSchema.safeParse(aircraft);
		if (validated.success) {
			results.push(validated.data);
		} else {
			parseErrors++;
			if (parseErrors <= 5) {
				console.warn(`[FAA] Parse error line ${i}: ${z.prettifyError(validated.error)}`);
			}
		}
	}

	if (parseErrors > 0) {
		console.warn(`[FAA] Total parse errors: ${parseErrors}/${lines.length - 1}`);
	}
	return results;
}

/** 한 줄 파싱 → Aircraft 원시 객체 (Zod 검증 전) */
function parseOneLine(
	line: string,
	acftRef: Map<string, string>,
	engineRef: Map<string, string>,
	currentYear: number,
	now: string,
): Record<string, unknown> | null {
	const cols = parseCsvLine(line);
	if (cols.length < 22) return null;

	const ownerName = cols[6];
	const yearMfr = Number.parseInt(cols[4], 10);
	if (!ownerName || Number.isNaN(yearMfr)) return null;

	const statusCode = cols[20];

	return {
		nNumber: `N${cols[0]}`,
		icao24: cols[21] ? cols[21].toLowerCase() : undefined,
		aircraftType: acftRef.get(cols[2]) ?? cols[2],
		engineType: engineRef.get(cols[3]) ?? cols[3],
		yearMfr,
		age: currentYear - yearMfr,
		ownerName,
		ownerCategory: classifyOwner(ownerName, cols[5]),
		ownerCity: cols[9] || undefined,
		ownerState: cols[10] || undefined,
		status: mapStatusCode(statusCode),
		parkedDays: 0,
		lastUpdated: now,
	};
}

function mapStatusCode(code: string): string {
	if (code === "V") return "ACTIVE";
	if (code === "X") return "RETIRED";
	return "UNKNOWN";
}

// ─── 소유자 분류 (완전 매칭 → 키워드 → registrantType) ─

/**
 * FIX #4: 3단계 매칭 전략
 * 1단계: 정확한 소유자명 사전(EXACT_OWNER_MAP) — O(1)
 * 2단계: 키워드 부분 매칭(KEYWORD_RULES) — 순서 보장
 * 3단계: FAA registrantType 코드 fallback
 */
function classifyOwner(name: string, registrantType: string): OwnerCategory {
	const upper = name.toUpperCase();

	// 1단계: 완전 매칭 (가장 정확)
	const exact = EXACT_OWNER_MAP.get(upper);
	if (exact) return exact;

	// 2단계: 키워드 매칭
	for (const rule of KEYWORD_RULES) {
		if (rule.keywords.some((kw) => upper.includes(kw))) {
			return rule.category;
		}
	}

	// 3단계: registrantType fallback
	if (registrantType === "5") return "GOVERNMENT";
	if (registrantType === "1") return "PRIVATE";

	return "UNKNOWN";
}
