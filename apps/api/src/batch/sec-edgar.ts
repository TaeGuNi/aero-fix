import type { EetcEngineRecord, EetcFiling } from "../domain/eetc-valuation.js";
import { EdgarSearchHitSchema, EetcEngineRecordSchema } from "../domain/eetc-valuation.js";

// ─── Constants ───────────────────────────────────────

const EDGAR_SEARCH_URL = "https://efts.sec.gov/LATEST/search-index";
const EDGAR_FULL_TEXT_URL = "https://efts.sec.gov/LATEST/search-index";
const SEC_BASE_URL = "https://www.sec.gov/Archives/edgar/data";

// Why: SEC EDGAR API는 최소 100ms 간격 요청을 권장 (rate limit: 10 req/sec)
const REQUEST_DELAY_MS = 200;
const MAX_RESULTS_PER_QUERY = 20;

// Why: User-Agent 헤더가 없으면 EDGAR가 403을 반환
const EDGAR_USER_AGENT = "AeroFix Research Bot contact@aerofix.dev";

// EETC 관련 검색 키워드
const EETC_SEARCH_QUERIES = [
	"enhanced equipment trust certificate aircraft engine",
	"EETC 424B2 CFM56 engine serial",
	"equipment trust certificate Boeing 737 engine collateral",
] as const;

// ─── Public API ──────────────────────────────────────

/**
 * SEC EDGAR Full Text Search API로 EETC 관련 공시를 검색.
 * Why: EETC 424B2 공시에는 엔진 시리얼 넘버와 감정가가 담보 테이블로 기재됨.
 */
export async function searchEetcFilings(query = EETC_SEARCH_QUERIES[0]): Promise<EetcFiling[]> {
	const searchUrl = buildSearchUrl(query);
	const response = await fetchWithEdgarHeaders(searchUrl);

	if (!response.ok) {
		console.error(`[SEC-EDGAR] Search failed: ${response.status}`);
		return [];
	}

	const raw: unknown = await response.json();
	const hits = parseSearchResults(raw);
	const filings: EetcFiling[] = [];

	for (const hit of hits.slice(0, MAX_RESULTS_PER_QUERY)) {
		await delay(REQUEST_DELAY_MS);
		const filing = await fetchAndParseFiling(hit);
		if (filing && filing.engines.length > 0) {
			filings.push(filing);
		}
	}

	console.log(`[SEC-EDGAR] Found ${filings.length} EETC filings with engine data`);
	return filings;
}

/**
 * 단일 공시 HTML에서 엔진 시리얼 + 감정가를 추출.
 */
export function extractEngineRecords(html: string, filingDate: string): EetcEngineRecord[] {
	const records: EetcEngineRecord[] = [];

	// Why: EETC 공시의 담보 테이블은 보통 "Engine" + "Serial" + "Appraised" 패턴
	const enginePattern = /(?:CFM56|V2500|LEAP)[- ]?\w+/gi;
	const serialPattern = /(?:ESN|S\/N|Serial\s*(?:No\.?|Number)?)\s*[:\s]*(\d{4,8})/gi;
	const valuePattern = /\$\s*([\d,]+(?:\.\d+)?)\s*(?:million|M)/gi;

	const engineMatches = [...html.matchAll(enginePattern)];
	const serialMatches = [...html.matchAll(serialPattern)];
	const valueMatches = [...html.matchAll(valuePattern)];

	// Why: 매치 수가 일치할 때만 안전하게 연결
	const count = Math.min(engineMatches.length, serialMatches.length, valueMatches.length);

	for (let i = 0; i < count; i++) {
		const engineType = engineMatches[i][0].trim();
		const serialNumber = serialMatches[i][1].trim();
		const rawValue = valueMatches[i][1].replace(/,/g, "");
		const appraisedValue = Math.round(Number.parseFloat(rawValue) * 1_000_000);

		const parsed = EetcEngineRecordSchema.safeParse({
			serialNumber,
			engineType,
			appraisedValue,
			appraisalDate: filingDate,
		});

		if (parsed.success) {
			records.push(parsed.data);
		}
	}

	return records;
}

// ─── Internal ────────────────────────────────────────

function buildSearchUrl(query: string): string {
	const params = new URLSearchParams({
		q: query,
		dateRange: "custom",
		startdt: "2020-01-01",
		enddt: new Date().toISOString().split("T")[0],
		forms: "424B2,S-1,S-3",
	});
	return `${EDGAR_SEARCH_URL}?${params.toString()}`;
}

async function fetchWithEdgarHeaders(url: string): Promise<Response> {
	return fetch(url, {
		headers: {
			"User-Agent": EDGAR_USER_AGENT,
			Accept: "application/json",
		},
	});
}

interface SearchHit {
	accessionNumber: string;
	filingDate: string;
	formType: string;
	companyName: string;
	fileUrl: string;
}

function parseSearchResults(raw: unknown): SearchHit[] {
	if (!isSearchResponse(raw)) return [];

	const hits: SearchHit[] = [];
	for (const hit of raw.hits.hits) {
		const source = hit._source;
		const displayNames = (
			Array.isArray(source.display_names) ? source.display_names : []
		) as unknown[];
		const firstName = typeof displayNames[0] === "string" ? displayNames[0] : "";

		const parsed = EdgarSearchHitSchema.safeParse({
			accessionNumber: typeof source.file_num === "string" ? source.file_num : "",
			filingDate: typeof source.file_date === "string" ? source.file_date : "",
			formType: typeof source.form_type === "string" ? source.form_type : "",
			companyName: firstName,
			fileUrl: typeof source.file_url === "string" ? source.file_url : "",
		});
		if (parsed.success) {
			hits.push(parsed.data);
		}
	}
	return hits;
}

function isSearchResponse(raw: unknown): raw is {
	hits: { hits: Array<{ _source: Record<string, unknown> }> };
} {
	return (
		typeof raw === "object" &&
		raw !== null &&
		"hits" in raw &&
		typeof (raw as Record<string, unknown>).hits === "object"
	);
}

async function fetchAndParseFiling(hit: SearchHit): Promise<EetcFiling | null> {
	if (!hit.fileUrl) return null;

	const url = `${SEC_BASE_URL}/${hit.fileUrl}`;
	const response = await fetchWithEdgarHeaders(url);
	if (!response.ok) return null;

	const html = await response.text();
	const engines = extractEngineRecords(html, hit.filingDate);

	const totalCollateralValue = engines.reduce((sum, e) => sum + e.appraisedValue, 0);

	return {
		cik: hit.accessionNumber,
		companyName: hit.companyName,
		filingType: hit.formType,
		filingDate: hit.filingDate,
		filingUrl: url,
		engines,
		totalCollateralValue,
	};
}

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
