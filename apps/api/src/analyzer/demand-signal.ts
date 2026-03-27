import { getPrisma } from "../storage/database.js";

export interface DemandSignal {
	engineType: string;
	sdrCount12m: number;
	adCount: number;
	demandLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
}

/**
 * 엔진 타입별 수요 신호 분석.
 * SDR 결함 빈도를 기반으로 수요 수준 판정.
 */
export async function analyzeDemandSignals(): Promise<DemandSignal[]> {
	const prisma = getPrisma();

	const cutoff = new Date();
	cutoff.setMonth(cutoff.getMonth() - 12);
	const cutoffStr = cutoff.toISOString().split("T")[0];

	const defects = await prisma.sdrDefect.groupBy({
		by: ["engineType"],
		where: { reportDate: { gte: cutoffStr } },
		_count: { id: true },
		orderBy: { _count: { id: "desc" } },
	});

	if (defects.length === 0) return [];

	const counts = defects.map((d) => d._count.id);
	const p80 = percentile(counts, 80);
	const p95 = percentile(counts, 95);

	return defects.map((d) => ({
		engineType: d.engineType,
		sdrCount12m: d._count.id,
		adCount: 0,
		demandLevel:
			d._count.id >= p95
				? "CRITICAL"
				: d._count.id >= p80
					? "HIGH"
					: d._count.id > 0
						? "MEDIUM"
						: "LOW",
	}));
}

export async function getDemandLevel(engineType: string): Promise<DemandSignal | null> {
	const signals = await analyzeDemandSignals();
	return signals.find((s) => s.engineType.toUpperCase().includes(engineType.toUpperCase())) ?? null;
}

function percentile(sorted: number[], p: number): number {
	const idx = Math.ceil((p / 100) * sorted.length) - 1;
	return sorted[Math.max(0, idx)];
}
