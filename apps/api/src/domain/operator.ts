import { z } from "zod/v4";

// ─── 운항사(Operator) 도메인 모델 ─────────────────────
export const OperatorSchema = z.object({
	icaoCode: z.string().length(3).describe("ICAO 3자리 코드 (예: KAL, AAL, DAL)"),
	iataCode: z.string().length(2).optional().describe("IATA 2자리 코드 (예: KE, AA, DL)"),
	name: z.string().describe("항공사 풀네임 (예: Korean Air)"),
	callsign: z.string().optional().describe("무선 호출 부호 (예: KOREANAIR)"),
	country: z.string().optional().describe("본사 소재 국가"),
	isActive: z.boolean().default(true),
});
export type Operator = z.infer<typeof OperatorSchema>;

// ─── Callsign 파싱 결과 ──────────────────────────────
export const ParsedCallsignSchema = z.object({
	raw: z.string().describe("원본 callsign (예: KAL411)"),
	icaoCode: z.string().length(3).describe("ICAO 항공사 코드"),
	flightNumber: z.string().describe("편명 (예: 411)"),
});
export type ParsedCallsign = z.infer<typeof ParsedCallsignSchema>;
