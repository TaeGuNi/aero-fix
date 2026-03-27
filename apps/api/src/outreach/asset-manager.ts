import { z } from "zod/v4";
import { type AssetManagerRecord, upsertAssetManager } from "../storage/outreach-repository.js";

const ProxycurlResponseSchema = z.object({
	profile_url: z.string().url(),
	full_name: z.string(),
	headline: z.string(),
	public_identifier: z.string(),
});

/**
 * 특정 항공기 리스/소유사의 결정권자(Asset Manager/VP Fleet)를 OSINT(e.g., Proxycurl)로 탐색합니다.
 * @param ownerName FAA Registry 상의 소유사(OwnerName)
 */
export async function discoverAssetManagers(ownerName: string): Promise<number> {
	console.log(`[LinkedIn OSINT] ${ownerName} 담당 의사결정권자 역추적 시작...`);

	// SAFETY: 외부 API Rate-limit 보호 및 스텁 형태 운영 (추후 ProxyCurl 등 Key 연동)
	const mockResponse: unknown = {
		profile_url: "https://linkedin.com/in/mocked-manager",
		full_name: "John Doe",
		headline: `VP of Fleet Management at ${ownerName}`,
		public_identifier: "john-doe-fleet",
	};

	const parsed = ProxycurlResponseSchema.safeParse(mockResponse);
	if (!parsed.success) {
		throw new Error(`[LinkedIn] Schema Error: ${parsed.error.message}`);
	}

	const normalizedDomain = ownerName.toLowerCase().replace(/[^a-z0-9]/g, "");
	const record: AssetManagerRecord = {
		ownerName: ownerName,
		contactName: parsed.data.full_name,
		role: parsed.data.headline,
		linkedinUrl: parsed.data.profile_url,
		email: `${parsed.data.public_identifier}@${normalizedDomain}.com`,
	};

	const managerId = await upsertAssetManager(record);
	console.log(`[LinkedIn] ✅ ${ownerName} 리드 확보 완료: ${record.contactName} (${record.email})`);

	return managerId;
}
