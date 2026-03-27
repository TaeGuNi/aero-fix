import type { AirworthinessDirective } from "../batch/faa-ad.js";
import { getPrisma } from "./database.js";

/**
 * FAA Airworthiness Directives 저장 (정비/긴급한계선)
 */
export async function insertFaaAds(
	ads: AirworthinessDirective[],
	engineType: string,
): Promise<void> {
	const prisma = getPrisma();
	await prisma.faaAd.createMany({
		data: ads.map((ad) => ({
			adNumber: ad.adNumber,
			engineType: engineType,
			effectiveDate: ad.effectiveDate,
			subject: ad.subject,
			isEmergency: ad.isEmergency,
		})),
		skipDuplicates: true,
	});
}
