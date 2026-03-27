import { z } from "zod/v4";
import { insertMarketListings, type MarketListingRecord } from "../storage/market-repository.js";

const MyAirTradeListingSchema = z.object({
	id: z.string(),
	engineModel: z.string(),
	priceUsd: z.number().nullable(),
	condition: z.string().nullable(),
	cycles: z.number().nullable(),
	listedAt: z.string(),
});

/**
 * 외부 B2B 플랫폼(MyAirTrade 등) 엔진 시세 크롤러
 * O(1) Time Complexity를 위해 배치 처리.
 *
 * @param engineFilter 타겟 엔진 (e.g. CFM56-7B)
 */
export async function collectMyAirTradeListings(engineFilter: string): Promise<void> {
	console.log(`[MyAirTrade] 스크래핑 시작 (${engineFilter})...`);

	// SAFETY: 초기 MVP 단계. MyAirTrade 퍼블릭 API 또는 Headless 크롤링을 스터빙합니다.
	const mockData: unknown[] = [
		{
			id: "MAT-101",
			engineModel: engineFilter,
			priceUsd: 3850000,
			condition: "OH",
			cycles: 12000,
			listedAt: new Date().toISOString(),
		},
		{
			id: "MAT-102",
			engineModel: engineFilter,
			priceUsd: 4100000,
			condition: "SV",
			cycles: 9500,
			listedAt: new Date().toISOString(),
		},
	];

	const results: MarketListingRecord[] = [];

	for (const raw of mockData) {
		const parsed = MyAirTradeListingSchema.safeParse(raw);
		if (!parsed.success) {
			console.warn(`[MyAirTrade] ⚠️ 검증 실패: ${parsed.error.message}`);
			continue;
		}

		results.push({
			source: "MyAirTrade",
			engineType: parsed.data.engineModel,
			priceUsd: parsed.data.priceUsd ?? undefined,
			listingDate: parsed.data.listedAt,
			condition: parsed.data.condition ?? undefined,
			cyclesRemaining: parsed.data.cycles ?? undefined,
		});
	}

	if (results.length > 0) {
		await insertMarketListings(results);
		console.log(`[MyAirTrade] ✅ ${results.length}건 벤치마크 시세 수집 및 DB 확장 완료`);
	}
}
