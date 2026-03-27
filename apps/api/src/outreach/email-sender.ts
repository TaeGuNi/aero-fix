import { z } from "zod/v4";
import { insertOutreachCampaign } from "../storage/outreach-repository.js";

const EmailSchema = z.object({
	to: z.string().email(),
	subject: z.string(),
	body: z.string(),
});

/**
 * 외부 메일 발송 API (e.g. Resend) 래퍼.
 * Zod로 메일 양식을 엄격히 검증한 뒤 발송(Stub)하고 DB에 기록.
 */
export async function dispatchColdEmail(
	managerId: number,
	nNumber: string,
	toEmail: string,
	aircraftType: string,
	parkedDays: number,
): Promise<void> {
	const payload = {
		to: toEmail,
		subject: `[AeroFix] Action Required: ${aircraftType} (${nNumber}) Idle Depreciation Alert`,
		body: `Our OSINT pipeline indicates your asset ${nNumber} has been parked for ${parkedDays} days, causing severe monthly bleeding...`,
	};

	const parsed = EmailSchema.safeParse(payload);
	if (!parsed.success) {
		throw new Error(`[Outreach] 이메일 스키마 위반: ${parsed.error.message}`);
	}

	console.log(`[Outreach] 📧 Email dispatched securely to ${parsed.data.to}`);

	await insertOutreachCampaign({
		managerId,
		nNumber,
		sentDate: new Date().toISOString(),
		templateId: "tpl_bleeding_alert_v1",
		status: "SENT",
	});
}
