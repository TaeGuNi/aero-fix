import { z } from "zod/v4";
import { AircraftStatusEnum, OwnerCategoryEnum } from "./aircraft.js";

// ─── Hot Lead (영업 타깃) ─────────────────────────────
export const HotLeadSchema = z.object({
	// 기체 정보
	nNumber: z.string(),
	aircraftType: z.string(),
	engineType: z.string(),
	age: z.number(),
	ownerName: z.string(),
	ownerCategory: OwnerCategoryEnum,

	// 상태
	status: AircraftStatusEnum,
	parkedDays: z.number().int(),
	lastLat: z.number().optional(),
	lastLon: z.number().optional(),
	nearBoneyard: z.string().optional().describe("근접 Boneyard명 (있을 경우)"),

	// 추이
	flightTrend: z.enum(["STABLE", "DECLINING", "STOPPED"]),
	trendChangePercent: z.number(),

	// 수요 신호
	sdrDefectCount: z.number().int().describe("최근 12개월 SDR 결함 건수 (기종 기준)"),

	// 스코어링 (0~100)
	dealScore: z.number().int().min(0).max(100).describe("딜 우선순위 점수"),
	isHotLead: z.boolean(),
	reasons: z.array(z.string()).describe("Hot Lead로 분류된 이유 목록"),

	// 영업 추적
	contactFound: z.boolean().default(false),
	contactEmail: z.string().optional(),
	contactName: z.string().optional(),
	emailSent: z.boolean().default(false),
	emailSentDate: z.string().optional(),
	response: z.enum(["NONE", "REPLIED", "MEETING", "REJECTED"]).default("NONE"),
	notes: z.string().optional(),
});
export type HotLead = z.infer<typeof HotLeadSchema>;

// ─── 분석 리포트 (주간 산출물) ────────────────────────
export const WeeklyReportSchema = z.object({
	reportDate: z.string(),
	totalTracked: z.number().int(),
	totalParked: z.number().int(),
	newParkedThisWeek: z.number().int(),
	decliningThisWeek: z.number().int(),
	hotLeadCount: z.number().int(),
	hotLeads: z.array(HotLeadSchema),
});
export type WeeklyReport = z.infer<typeof WeeklyReportSchema>;
