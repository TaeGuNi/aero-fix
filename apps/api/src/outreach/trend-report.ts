import { getStats } from "../storage/repository.js";

/**
 * 에어프레임/엔진 기종별 파크드(유휴) 현황을 주간 집계하여 SaaS 구독자에게 배포하는 파이프라인
 */
export async function publishSupplyTrendReport(): Promise<void> {
	console.log("[SaaS] 📊 Supply Trend 리포트 생성 중...");
	const stats = await getStats();

	const reportPayload = {
		reportDate: new Date().toISOString(),
		totalParked: stats.parkedCount,
		cfm56Parked: stats.totalCfm56,
		marketSentiment: stats.parkedCount > 200 ? "BEAR" : "BULL",
	};

	// SAFETY: MVP 환경에서는 발송 로직 대신 콘솔 출력으로 스터빙
	console.log("[SaaS] ✅ 리포트 발송 대기열 삽입 완료:", JSON.stringify(reportPayload, null, 2));
}
