import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Operator, ParsedCallsign } from "../domain/operator.js";

// ─── 정적 항공사 DB (주요 항공사) ────────────────────
// Why: OpenFlights 6,000+ 항공사 전체를 런타임에 로드하는 대신
// 주요 상용 항공사만 정적으로 포함. 나머지는 CSV 파일에서 lazy load.

const MAJOR_OPERATORS: ReadonlyMap<string, Operator> = new Map([
	// ── 미국 ──
	[
		"AAL",
		{
			icaoCode: "AAL",
			iataCode: "AA",
			name: "American Airlines",
			country: "United States",
			isActive: true,
		},
	],
	[
		"DAL",
		{
			icaoCode: "DAL",
			iataCode: "DL",
			name: "Delta Air Lines",
			country: "United States",
			isActive: true,
		},
	],
	[
		"UAL",
		{
			icaoCode: "UAL",
			iataCode: "UA",
			name: "United Airlines",
			country: "United States",
			isActive: true,
		},
	],
	[
		"SWA",
		{
			icaoCode: "SWA",
			iataCode: "WN",
			name: "Southwest Airlines",
			country: "United States",
			isActive: true,
		},
	],
	[
		"JBU",
		{
			icaoCode: "JBU",
			iataCode: "B6",
			name: "JetBlue Airways",
			country: "United States",
			isActive: true,
		},
	],
	[
		"NKS",
		{
			icaoCode: "NKS",
			iataCode: "NK",
			name: "Spirit Airlines",
			country: "United States",
			isActive: true,
		},
	],
	[
		"FFT",
		{
			icaoCode: "FFT",
			iataCode: "F9",
			name: "Frontier Airlines",
			country: "United States",
			isActive: true,
		},
	],
	[
		"HAL",
		{
			icaoCode: "HAL",
			iataCode: "HA",
			name: "Hawaiian Airlines",
			country: "United States",
			isActive: true,
		},
	],
	[
		"AAY",
		{
			icaoCode: "AAY",
			iataCode: "G4",
			name: "Allegiant Air",
			country: "United States",
			isActive: true,
		},
	],
	[
		"ASA",
		{
			icaoCode: "ASA",
			iataCode: "AS",
			name: "Alaska Airlines",
			country: "United States",
			isActive: true,
		},
	],
	[
		"FDX",
		{
			icaoCode: "FDX",
			iataCode: "FX",
			name: "FedEx Express",
			country: "United States",
			isActive: true,
		},
	],
	[
		"UPS",
		{
			icaoCode: "UPS",
			iataCode: "5X",
			name: "UPS Airlines",
			country: "United States",
			isActive: true,
		},
	],
	// ── 한국 ──
	[
		"KAL",
		{ icaoCode: "KAL", iataCode: "KE", name: "Korean Air", country: "South Korea", isActive: true },
	],
	[
		"AAR",
		{
			icaoCode: "AAR",
			iataCode: "OZ",
			name: "Asiana Airlines",
			country: "South Korea",
			isActive: true,
		},
	],
	[
		"JNA",
		{ icaoCode: "JNA", iataCode: "7C", name: "Jeju Air", country: "South Korea", isActive: true },
	],
	[
		"JJA",
		{ icaoCode: "JJA", iataCode: "LJ", name: "Jin Air", country: "South Korea", isActive: true },
	],
	[
		"TWB",
		{ icaoCode: "TWB", iataCode: "TW", name: "T'way Air", country: "South Korea", isActive: true },
	],
	[
		"ABL",
		{ icaoCode: "ABL", iataCode: "BX", name: "Air Busan", country: "South Korea", isActive: true },
	],
	// ── 유럽 ──
	["RYR", { icaoCode: "RYR", iataCode: "FR", name: "Ryanair", country: "Ireland", isActive: true }],
	[
		"EZY",
		{ icaoCode: "EZY", iataCode: "U2", name: "easyJet", country: "United Kingdom", isActive: true },
	],
	[
		"DLH",
		{ icaoCode: "DLH", iataCode: "LH", name: "Lufthansa", country: "Germany", isActive: true },
	],
	[
		"AFR",
		{ icaoCode: "AFR", iataCode: "AF", name: "Air France", country: "France", isActive: true },
	],
	[
		"BAW",
		{
			icaoCode: "BAW",
			iataCode: "BA",
			name: "British Airways",
			country: "United Kingdom",
			isActive: true,
		},
	],
	[
		"SAS",
		{
			icaoCode: "SAS",
			iataCode: "SK",
			name: "SAS Scandinavian",
			country: "Sweden",
			isActive: true,
		},
	],
	[
		"KLM",
		{
			icaoCode: "KLM",
			iataCode: "KL",
			name: "KLM Royal Dutch",
			country: "Netherlands",
			isActive: true,
		},
	],
	["IBE", { icaoCode: "IBE", iataCode: "IB", name: "Iberia", country: "Spain", isActive: true }],
	["VLG", { icaoCode: "VLG", iataCode: "VY", name: "Vueling", country: "Spain", isActive: true }],
	[
		"WZZ",
		{ icaoCode: "WZZ", iataCode: "W6", name: "Wizz Air", country: "Hungary", isActive: true },
	],
	[
		"THY",
		{
			icaoCode: "THY",
			iataCode: "TK",
			name: "Turkish Airlines",
			country: "Turkey",
			isActive: true,
		},
	],
	// ── 아시아 ──
	["CCA", { icaoCode: "CCA", iataCode: "CA", name: "Air China", country: "China", isActive: true }],
	[
		"CES",
		{ icaoCode: "CES", iataCode: "MU", name: "China Eastern", country: "China", isActive: true },
	],
	[
		"CSN",
		{ icaoCode: "CSN", iataCode: "CZ", name: "China Southern", country: "China", isActive: true },
	],
	[
		"ANA",
		{
			icaoCode: "ANA",
			iataCode: "NH",
			name: "All Nippon Airways",
			country: "Japan",
			isActive: true,
		},
	],
	[
		"JAL",
		{ icaoCode: "JAL", iataCode: "JL", name: "Japan Airlines", country: "Japan", isActive: true },
	],
	[
		"SIA",
		{
			icaoCode: "SIA",
			iataCode: "SQ",
			name: "Singapore Airlines",
			country: "Singapore",
			isActive: true,
		},
	],
	[
		"CPA",
		{
			icaoCode: "CPA",
			iataCode: "CX",
			name: "Cathay Pacific",
			country: "Hong Kong",
			isActive: true,
		},
	],
	["EVA", { icaoCode: "EVA", iataCode: "BR", name: "EVA Air", country: "Taiwan", isActive: true }],
	[
		"THA",
		{ icaoCode: "THA", iataCode: "TG", name: "Thai Airways", country: "Thailand", isActive: true },
	],
	[
		"MAS",
		{
			icaoCode: "MAS",
			iataCode: "MH",
			name: "Malaysia Airlines",
			country: "Malaysia",
			isActive: true,
		},
	],
	[
		"QFA",
		{ icaoCode: "QFA", iataCode: "QF", name: "Qantas", country: "Australia", isActive: true },
	],
	[
		"GIA",
		{
			icaoCode: "GIA",
			iataCode: "GA",
			name: "Garuda Indonesia",
			country: "Indonesia",
			isActive: true,
		},
	],
	[
		"VNM",
		{
			icaoCode: "VNM",
			iataCode: "VN",
			name: "Vietnam Airlines",
			country: "Vietnam",
			isActive: true,
		},
	],
	["AIC", { icaoCode: "AIC", iataCode: "AI", name: "Air India", country: "India", isActive: true }],
	// ── 중동 ──
	["UAE", { icaoCode: "UAE", iataCode: "EK", name: "Emirates", country: "UAE", isActive: true }],
	[
		"QTR",
		{ icaoCode: "QTR", iataCode: "QR", name: "Qatar Airways", country: "Qatar", isActive: true },
	],
	[
		"ETH",
		{
			icaoCode: "ETH",
			iataCode: "ET",
			name: "Ethiopian Airlines",
			country: "Ethiopia",
			isActive: true,
		},
	],
	[
		"ETD",
		{ icaoCode: "ETD", iataCode: "EY", name: "Etihad Airways", country: "UAE", isActive: true },
	],
	[
		"SAA",
		{
			icaoCode: "SAA",
			iataCode: "SA",
			name: "South African Airways",
			country: "South Africa",
			isActive: true,
		},
	],
	// ── 중남미 ──
	[
		"LAN",
		{ icaoCode: "LAN", iataCode: "LA", name: "LATAM Airlines", country: "Chile", isActive: true },
	],
	[
		"GLO",
		{
			icaoCode: "GLO",
			iataCode: "G3",
			name: "Gol Linhas Aéreas",
			country: "Brazil",
			isActive: true,
		},
	],
	[
		"AZU",
		{ icaoCode: "AZU", iataCode: "AD", name: "Azul Brazilian", country: "Brazil", isActive: true },
	],
	[
		"AMX",
		{ icaoCode: "AMX", iataCode: "AM", name: "Aeromexico", country: "Mexico", isActive: true },
	],
	// ── 캐나다 ──
	[
		"ACA",
		{ icaoCode: "ACA", iataCode: "AC", name: "Air Canada", country: "Canada", isActive: true },
	],
	["WJA", { icaoCode: "WJA", iataCode: "WS", name: "WestJet", country: "Canada", isActive: true }],
]);

const CALLSIGN_REGEX = /^([A-Z]{3})(\d{1,4}[A-Z]?)$/;

let extendedCache: Map<string, Operator> | null = null;

// ─── Public API ──────────────────────────────────────

/** ICAO 3자리 코드로 운항사 조회 */
export function resolveOperatorByIcao(icaoCode: string): Operator | null {
	const upper = icaoCode.toUpperCase();
	const major = MAJOR_OPERATORS.get(upper);
	if (major) return major;

	return getExtendedDb().get(upper) ?? null;
}

/** ADS-B callsign(예: "KAL411") → ParsedCallsign */
export function parseCallsign(raw: string): ParsedCallsign | null {
	const trimmed = raw.trim().toUpperCase();
	if (trimmed.length < 4) return null;

	const match = CALLSIGN_REGEX.exec(trimmed);
	if (!match) return null;

	return {
		raw: trimmed,
		icaoCode: match[1],
		flightNumber: match[2],
	};
}

/** 전체 등록된 운항사 수 반환 */
export function getOperatorCount(): number {
	return MAJOR_OPERATORS.size + getExtendedDb().size;
}

/** 모든 운항사 목록 반환 */
export function getAllOperators(): Operator[] {
	const merged = new Map(MAJOR_OPERATORS);
	for (const [k, v] of getExtendedDb()) {
		if (!merged.has(k)) merged.set(k, v);
	}
	return Array.from(merged.values());
}

// ─── OpenFlights CSV Lazy Loader ─────────────────────

function getExtendedDb(): Map<string, Operator> {
	if (extendedCache) return extendedCache;

	extendedCache = new Map();
	const csvPath = join(process.cwd(), "data", "airlines.dat");

	try {
		const content = readFileSync(csvPath, "utf-8");
		for (const line of content.split("\n")) {
			const operator = parseAirlineLine(line);
			if (operator && !MAJOR_OPERATORS.has(operator.icaoCode)) {
				extendedCache.set(operator.icaoCode, operator);
			}
		}
	} catch {
		// Why: airlines.dat가 없으면 MAJOR_OPERATORS만 사용
	}

	return extendedCache;
}

function parseAirlineLine(line: string): Operator | null {
	const fields = line.split(",").map((f) => f.replace(/^"|"$/g, ""));
	if (fields.length < 8) return null;

	const name = fields[1];
	const iata = fields[3];
	const icao = fields[4];
	const country = fields[6];
	const active = fields[7];

	if (!icao || icao.length !== 3 || icao === "\\N" || icao === "N/A") return null;
	if (!name || name === "\\N") return null;

	return {
		icaoCode: icao,
		iataCode: iata && iata.length === 2 && iata !== "\\N" ? iata : undefined,
		name,
		country: country && country !== "\\N" ? country : undefined,
		isActive: active === "Y",
	};
}
