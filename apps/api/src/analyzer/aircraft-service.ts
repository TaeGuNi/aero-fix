import type { AircraftQuery, AircraftWithLead } from "../domain/aircraft.js";
import { buildEetcValuationCache } from "../storage/eetc-repository.js";
import { findAircraftWithLeads } from "../storage/repository.js";
import { estimateBatchValues, getMonthlyLeaseRate } from "./estimate-value.js";
import {
	assessUrgency,
	buildDepreciationForecast,
	calculateInactionCost,
} from "./inaction-analyzer.js";

export interface EnrichedAircraft extends AircraftWithLead {
	estimatedValue: number;
	partOutValue: number;
	partOutBreakdown: unknown | null;
	valuationConfidence: "HIGH" | "MEDIUM" | "LOW";
	valuationMethod: string | null;
	valuationVariant: string | null;
	inactionCost: unknown | null;
	urgency: unknown | null;
	eetcBenchmark: number | null;
}

export async function getEnrichedAircraftList(query: AircraftQuery): Promise<{
	count: number;
	aircraft: EnrichedAircraft[];
	nextCursor: string | null;
	hasMore: boolean;
}> {
	const { data: page, nextCursor, hasMore } = await findAircraftWithLeads(query);

	const valuations = estimateBatchValues(
		page.map((r) => ({
			nNumber: r.nNumber,
			engineType: r.engineType,
			age: r.age,
		})),
	);

	const eetcCache = await buildEetcValuationCache("CFM56-7B");
	const eetcValues = Array.from(eetcCache.values());
	const eetcAvg =
		eetcValues.length > 0 ? eetcValues.reduce((a, b) => a + b, 0) / eetcValues.length : null;

	const aircraft = page.map((r): EnrichedAircraft => {
		const val = valuations.get(r.nNumber);
		const isParked = r.status === "PARKED" || r.status === "STORED";
		const engineValue = val?.estimatedValue ?? 0;
		const monthlyLease = getMonthlyLeaseRate(r.engineType);

		const inactionCost =
			isParked && engineValue > 0
				? calculateInactionCost(r.parkedDays, engineValue, monthlyLease)
				: null;

		const forecast =
			engineValue > 0 && val?.variant
				? buildDepreciationForecast(val.variant, engineValue, monthlyLease)
				: null;

		const urgency =
			inactionCost && forecast ? assessUrgency(inactionCost, forecast, r.parkedDays) : null;

		return {
			...r,
			estimatedValue: engineValue,
			partOutValue: val?.partOutValue ?? 0,
			partOutBreakdown: val?.partOutBreakdown ?? null,
			valuationConfidence: val?.confidence ?? "LOW",
			valuationMethod: val?.method ?? null,
			valuationVariant: val?.variant ?? null,
			inactionCost,
			urgency,
			eetcBenchmark: eetcAvg,
		};
	});

	return {
		count: aircraft.length,
		aircraft,
		nextCursor,
		hasMore,
	};
}
