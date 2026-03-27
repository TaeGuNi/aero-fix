import { z } from "zod/v4";

// ─── FAA Registry 기본 레코드 ─────────────────────────
export const FAARecordSchema = z.object({
	nNumber: z.string().describe("FAA N-번호 (예: N12345)"),
	serialNumber: z.string().optional(),
	aircraftMfrModelCode: z.string(),
	engineMfrModelCode: z.string(),
	yearMfr: z
		.number()
		.int()
		.min(1950)
		.max(new Date().getFullYear() + 5),
	registrantType: z.enum([
		"Individual",
		"Partnership",
		"Corporation",
		"CoOwned",
		"Government",
		"LLC",
		"NonCitizen",
		"NonCitizenCorp",
	]),
	ownerName: z.string(),
	ownerCity: z.string().optional(),
	ownerState: z.string().optional(),
	ownerCountry: z.string().optional(),
	aircraftType: z.string().describe("기종명 (예: 737-824)"),
	engineType: z.string().describe("엔진 모델명 (예: CFM56-7B27)"),
	modeSCodeHex: z.string().optional().describe("MODE S CODE (HEX) → icao24 변환"),
	statusCode: z.string().optional().describe("FAA 등록 상태"),
});
export type FAARecord = z.infer<typeof FAARecordSchema>;

// ─── 항공기 상태 ──────────────────────────────────────
export const AircraftStatusEnum = z.enum([
	"ACTIVE",
	"REDUCING",
	"PARKED",
	"STORED",
	"RETIRED",
	"UNKNOWN",
]);
export type AircraftStatus = z.infer<typeof AircraftStatusEnum>;

// ─── 소유자 유형 ──────────────────────────────────────
export const OwnerCategoryEnum = z.enum([
	"AIRLINE",
	"LESSOR",
	"FINANCE",
	"MRO",
	"GOVERNMENT",
	"PRIVATE",
	"TRUSTEE",
	"UNKNOWN",
]);
export type OwnerCategory = z.infer<typeof OwnerCategoryEnum>;

// ─── 통합 항공기 모델 ────────────────────────────────
export const AircraftSchema = z.object({
	nNumber: z.string(),
	icao24: z.string().optional(),
	aircraftType: z.string(),
	engineType: z.string(),
	yearMfr: z.number().int(),
	age: z.number().describe("기령 (년)"),
	ownerName: z.string(),
	ownerCategory: OwnerCategoryEnum,
	ownerCity: z.string().optional(),
	ownerState: z.string().optional(),
	status: AircraftStatusEnum,
	parkedDays: z.number().int().min(0).describe("파크드 일수 (0이면 Active)"),
	lastSeenLat: z.number().optional(),
	lastSeenLon: z.number().optional(),
	lastSeenDate: z.string().optional().describe("마지막 ADS-B 감지 일자 (ISO 8601)"),
	lastUpdated: z.string().describe("데이터 갱신 일자 (ISO 8601)"),
});
export type Aircraft = z.infer<typeof AircraftSchema>;

// ─── Hot Lead 모델 ─────────────────────────────────────
export const HotLeadSchema = z.object({
	isHotLead: z.boolean(),
	reasons: z.string().nullable(),
	contactFound: z.boolean(),
	emailSent: z.boolean(),
	response: z.string(),
});
export type HotLead = z.infer<typeof HotLeadSchema>;

// ─── 리드 포함 항공기 ────────────────────────────────
export const AircraftWithLeadSchema = AircraftSchema.extend({
	operatorIcao: z.string().nullable().optional(),
	operatorIata: z.string().nullable().optional(),
	operatorName: z.string().nullable().optional(),
	operatorCountry: z.string().nullable().optional(),
	hotLead: HotLeadSchema.nullable(),
});
export type AircraftWithLead = z.infer<typeof AircraftWithLeadSchema>;

// ─── API Query 스키마 ────────────────────────────────
export const AircraftQuerySchema = z.object({
	engine: z.string().default("CFM56-7B"),
	status: z.string().optional(),
	minAge: z.coerce.number().int().min(0).default(0),
	minParkedDays: z.coerce.number().int().min(0).default(0),
	ownerCategory: z.string().optional(),
	operatorIcao: z.string().optional(),
	hotOnly: z
		.enum(["true", "false"])
		.transform((v) => v === "true")
		.catch(false),
	limit: z.coerce.number().int().min(1).max(200).default(50),
	cursor: z.string().optional(),
});
export type AircraftQuery = z.infer<typeof AircraftQuerySchema>;
