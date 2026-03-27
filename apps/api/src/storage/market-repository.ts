import { getPrisma } from "./database.js";

export interface MarketListingRecord {
	source: string;
	engineType: string;
	priceUsd?: number;
	listingDate: string;
	condition?: string;
	cyclesRemaining?: number;
}

export async function insertMarketListings(listings: MarketListingRecord[]): Promise<void> {
	const prisma = getPrisma();
	await prisma.marketListing.createMany({
		data: listings.map((l) => ({
			source: l.source,
			engineType: l.engineType,
			priceUsd: l.priceUsd ?? null,
			listingDate: l.listingDate,
			condition: l.condition ?? null,
			cyclesRemaining: l.cyclesRemaining ?? null,
		})),
		skipDuplicates: true,
	});
}

/**
 * Returns the average listing price for an engine type within the last 30 days
 */
export async function getMarketBenchmark(
	engineType: string,
): Promise<{ avgPriceUsd: number; sampleSize: number } | null> {
	const prisma = getPrisma();
	const thirtyDaysAgo = new Date();
	thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

	const records = await prisma.marketListing.findMany({
		where: {
			engineType: { contains: engineType },
			priceUsd: { not: null },
			listingDate: { gte: thirtyDaysAgo.toISOString().split("T")[0] },
		},
	});

	if (records.length === 0) return null;

	const validPrices = records.map((r) => r.priceUsd).filter(Boolean) as number[];
	if (validPrices.length === 0) return null;

	const sum = validPrices.reduce((a, b) => a + b, 0);
	return { avgPriceUsd: sum / validPrices.length, sampleSize: validPrices.length };
}
