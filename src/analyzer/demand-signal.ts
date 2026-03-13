import { getDb } from "../storage/database.js";

export interface DemandSignal {
	engineType: string;
	sdrCount12m: number;
	adCount: number;
	demandLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
}

/**
 * 엔진 타입별 수요 신호 분석.
 * SDR 결함 빈도와 활성 AD 수를 기반으로 수요 수준 판정.
 */
export async function analyzeDemandSignals(): Promise<DemandSignal[]> {
	const db = await getDb();

	// SAFETY: SQL이 engine_type(TEXT)과 cnt(INTEGER COUNT)만 반환
	const sdrRows = db.prepare(`
		SELECT engine_type, COUNT(*) as cnt
		FROM sdr_defect
		WHERE report_date >= date('now', '-12 months')
		GROUP BY engine_type
		ORDER BY cnt DESC
	`).all() as { engine_type: string; cnt: number }[];

	if (sdrRows.length === 0) return [];

	// 상위 20% 기준
	const counts = sdrRows.map((r) => r.cnt);
	const p80 = percentile(counts, 80);
	const p95 = percentile(counts, 95);

	return sdrRows.map((row) => ({
		engineType: row.engine_type,
		sdrCount12m: row.cnt,
		adCount: 0, // AD는 현재 수동 입력, 향후 자동화
		demandLevel:
			row.cnt >= p95
				? "CRITICAL"
				: row.cnt >= p80
					? "HIGH"
					: row.cnt > 0
						? "MEDIUM"
						: "LOW",
	}));
}

/**
 * 특정 엔진 타입의 수요 수준을 반환
 */
export async function getDemandLevel(engineType: string): Promise<DemandSignal | null> {
	const signals = await analyzeDemandSignals();
	return (
		signals.find((s) =>
			s.engineType.toUpperCase().includes(engineType.toUpperCase()),
		) ?? null
	);
}

function percentile(sorted: number[], p: number): number {
	const idx = Math.ceil((p / 100) * sorted.length) - 1;
	return sorted[Math.max(0, idx)];
}
