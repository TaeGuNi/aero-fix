import type { EetcFiling } from "../domain/eetc-valuation.js";
import { getPrisma } from "./database.js";

const BATCH_SIZE = 50;

/**
 * SEC EDGAR EETC 공시 및 엔진 담보 가치를 저장합니다.
 * Why: 공시는 불변(Immutable) 데이터이므로, 기존 존재 시 엔진 목록을 덮어쓰지 않고 무시합니다.
 */
export async function insertEetcFilings(filings: EetcFiling[]): Promise<void> {
	const prisma = getPrisma();

	for (let i = 0; i < filings.length; i += BATCH_SIZE) {
		const batch = filings.slice(i, i + BATCH_SIZE);

		await prisma.$transaction(
			batch.map((f) =>
				prisma.eetcFiling.upsert({
					where: { accessionNumber: f.cik },
					create: {
						accessionNumber: f.cik,
						companyName: f.companyName,
						filingType: f.filingType,
						filingDate: f.filingDate,
						filingUrl: f.filingUrl,
						totalCollateralValue: f.totalCollateralValue,
						engines: {
							create: f.engines.map((e) => ({
								serialNumber: e.serialNumber,
								engineType: e.engineType,
								appraisedValue: e.appraisedValue,
								appraisalDate: e.appraisalDate,
							})),
						},
					},
					update: {}, // Immutable, do nothing
				}),
			),
		);
	}
}

/**
 * O(1) 조회를 위한 ESN(엔진 시리얼) -> 실 감정가 매핑 캐시 빌드
 * @param engineType 필터링할 엔진 타입 (e.g., CFM56-7B)
 */
export async function buildEetcValuationCache(engineType: string): Promise<Map<string, number>> {
	const prisma = getPrisma();
	const records = await prisma.eetcEngineRecord.findMany({
		where: { engineType: { contains: engineType } },
		orderBy: { appraisalDate: "desc" },
	});

	const cache = new Map<string, number>();
	// Why: 최신 appraisalDate 순으로 정렬되었으므로, Map에 처음 Set되는 것이 최신 감정가.
	for (const r of records) {
		if (!cache.has(r.serialNumber)) {
			cache.set(r.serialNumber, r.appraisedValue);
		}
	}

	return cache;
}
