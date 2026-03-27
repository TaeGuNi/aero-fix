import { z } from "zod/v4";
import { HotLeadDtoSchema } from "./hot-lead.dto.js";

export const AircraftRowSchema = z.object({
	nNumber: z.string(),
	icao24: z.string().nullable(),
	aircraftType: z.string(),
	engineType: z.string(),
	yearMfr: z.number(),
	age: z.number(),
	ownerName: z.string(),
	ownerCategory: z.string(),
	ownerCity: z.string().nullable(),
	ownerState: z.string().nullable(),
	ownerCountry: z.string().nullable(),
	// 운항사
	operatorIcao: z.string().nullable(),
	operatorIata: z.string().nullable(),
	operatorName: z.string().nullable(),
	operatorCountry: z.string().nullable(),
	// 상태
	status: z.string(),
	parkedDays: z.number(),
	lastSeenLat: z.number().nullable(),
	lastSeenLon: z.number().nullable(),
	lastSeenDate: z.string().nullable(),
	lastUpdated: z.string(),
	// Hot Lead
	hotLead: HotLeadDtoSchema.nullable(),
	// Valuation
	estimatedValue: z.number().optional(),
	partOutValue: z.number().optional(),
	partOutBreakdown: z
		.object({
			engineValue: z.number(),
			landingGearValue: z.number(),
			apuValue: z.number(),
			airframeValue: z.number(),
			totalPartOutValue: z.number(),
		})
		.nullable()
		.optional(),
	valuationConfidence: z.string().optional(),
	valuationMethod: z.string().nullable().optional(),
	valuationVariant: z.string().nullable().optional(),
	inactionCost: z
		.object({
			baseValue: z.number(),
			monthlyDepreciation: z.number(),
			monthlyLeaseLoss: z.number(),
			totalMonthlyBleeding: z.number(),
		})
		.nullable()
		.optional(),
	urgency: z
		.object({
			level: z.string(),
			score: z.number(),
			reasons: z.array(z.string()),
		})
		.nullable()
		.optional(),
	eetcBenchmark: z.number().nullable().optional(),
});
export type AircraftRow = z.infer<typeof AircraftRowSchema>;

export const AircraftListResponseSchema = z.object({
	count: z.number(),
	aircraft: z.array(AircraftRowSchema),
	nextCursor: z.string().nullable(),
	hasMore: z.boolean(),
});
export type AircraftListResponse = z.infer<typeof AircraftListResponseSchema>;
