import { readFileSync, existsSync, mkdirSync, createWriteStream } from "node:fs";
import { join } from "node:path";

const RAW_DIR = join(process.cwd(), "data", "raw");

/**
 * FAA SDR (Service Difficulty Report) CSV를 다운로드하고 파싱한다.
 * SDR은 연도별 CSV로 제공된다.
 * URL 형식: https://av-info.faa.gov/sdrx/Download/csv?year=YYYY
 */
export interface SdrRecord {
	engineType: string;
	reportDate: string;
	defectDesc: string;
	partName: string;
	aircraftType: string;
}

export async function fetchSdrByYear(year: number): Promise<SdrRecord[]> {
	const url = `https://av-info.faa.gov/sdrx/Download/csv?year=${year}`;
	const filePath = join(RAW_DIR, `sdr_${year}.csv`);

	if (!existsSync(RAW_DIR)) {
		mkdirSync(RAW_DIR, { recursive: true });
	}

	console.log(`[SDR] Downloading SDR data for year ${year}...`);

	try {
		const resp = await fetch(url);
		if (!resp.ok) {
			console.warn(`[SDR] Download failed: ${resp.status}. Trying cached file...`);
			if (existsSync(filePath)) {
				return parseSdrCsv(filePath);
			}
			return [];
		}

		const text = await resp.text();
		const ws = createWriteStream(filePath);
		ws.write(text);
		ws.end();
		await new Promise<void>((resolve) => ws.on("finish", resolve));

		return parseSdrCsv(filePath);
	} catch (err) {
		console.warn(`[SDR] Error fetching SDR for ${year}:`, err);
		if (existsSync(filePath)) {
			return parseSdrCsv(filePath);
		}
		return [];
	}
}

function parseSdrCsv(path: string): SdrRecord[] {
	const content = readFileSync(path, "utf-8");
	const lines = content.split("\n");
	const records: SdrRecord[] = [];

	// SDR CSV 헤더를 찾아 컬럼 인덱스를 동적으로 결정
	if (lines.length < 2) return records;

	const header = lines[0].toLowerCase();
	const headerCols = header.split(",").map((h) => h.trim());

	const engineIdx = headerCols.findIndex(
		(h) => h.includes("engine") && h.includes("model"),
	);
	const dateIdx = headerCols.findIndex((h) => h.includes("report") && h.includes("date"));
	const descIdx = headerCols.findIndex(
		(h) => h.includes("description") || h.includes("discrepancy"),
	);
	const partIdx = headerCols.findIndex((h) => h.includes("part") && h.includes("name"));
	const acftIdx = headerCols.findIndex(
		(h) => h.includes("aircraft") && h.includes("model"),
	);

	for (let i = 1; i < lines.length; i++) {
		const cols = lines[i].split(",");
		if (cols.length < 5) continue;

		const engineType = cols[engineIdx >= 0 ? engineIdx : 0]?.trim() ?? "";
		const reportDate = cols[dateIdx >= 0 ? dateIdx : 1]?.trim() ?? "";
		const defectDesc = cols[descIdx >= 0 ? descIdx : 2]?.trim() ?? "";
		const partName = cols[partIdx >= 0 ? partIdx : 3]?.trim() ?? "";
		const aircraftType = cols[acftIdx >= 0 ? acftIdx : 4]?.trim() ?? "";

		if (engineType) {
			records.push({ engineType, reportDate, defectDesc, partName, aircraftType });
		}
	}

	console.log(`[SDR] Parsed ${records.length} SDR records for file: ${path}`);
	return records;
}

/**
 * 특정 엔진 타입의 SDR 건수를 집계한다.
 */
export function countSdrByEngine(
	records: SdrRecord[],
	engineTypePattern: string,
): number {
	const pattern = engineTypePattern.toUpperCase();
	return records.filter((r) =>
		r.engineType.toUpperCase().includes(pattern),
	).length;
}
