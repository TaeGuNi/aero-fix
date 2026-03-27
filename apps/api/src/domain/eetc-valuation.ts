import { z } from "zod/v4";

// ─── SEC EDGAR EETC 공시에서 추출한 엔진/기체 데이터 ──

export const EetcEngineRecordSchema = z.object({
	serialNumber: z.string().describe("엔진 시리얼 넘버 (ESN)"),
	engineType: z.string().describe("엔진 모델 (예: CFM56-7B24)"),
	appraisedValue: z.number().describe("EETC 공시 감정가 (USD)"),
	appraisalDate: z.string().describe("감정일 (YYYY-MM-DD)"),
	linkedNNumber: z.string().optional().describe("연결된 항공기 N-Number"),
	linkedMsn: z.string().optional().describe("항공기 MSN"),
});
export type EetcEngineRecord = z.infer<typeof EetcEngineRecordSchema>;

export const EetcFilingSchema = z.object({
	cik: z.string().describe("SEC CIK 번호"),
	companyName: z.string().describe("발행사 (예: United Airlines 2020-1 EETC)"),
	filingType: z.string().describe("공시 유형 (424B2, S-1 등)"),
	filingDate: z.string().describe("공시일 (YYYY-MM-DD)"),
	filingUrl: z.string().describe("SEC EDGAR 원본 URL"),
	engines: z.array(EetcEngineRecordSchema),
	totalCollateralValue: z.number().describe("전체 담보 가치 합계 (USD)"),
});
export type EetcFiling = z.infer<typeof EetcFilingSchema>;

// ─── EDGAR Full Text Search API 응답 ─────────────────

export const EdgarSearchHitSchema = z.object({
	accessionNumber: z.string(),
	filingDate: z.string(),
	formType: z.string(),
	companyName: z.string(),
	fileUrl: z.string(),
});
export type EdgarSearchHit = z.infer<typeof EdgarSearchHitSchema>;
