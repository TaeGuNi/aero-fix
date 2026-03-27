import { Hono } from "hono";
import { predictRetirementRisk } from "../../src/analyzer/retirement-predictor.js";

export const retirementRoute = new Hono();

retirementRoute.get("/", async (c) => {
	const q = c.req.query();
	const engine = q.engine ?? "CFM56-7B";
	const minRisk = q.minRisk ?? undefined;

	const predictions = await predictRetirementRisk(engine);

	const filtered = minRisk
		? predictions.filter((p) => p.riskLevel === minRisk || isRiskAbove(p.riskLevel, minRisk))
		: predictions;

	const sorted = filtered.sort((a, b) => b.adjustedProbability - a.adjustedProbability);

	return c.json({
		count: sorted.length,
		predictions: sorted.slice(0, 100),
	});
});

const RISK_ORDER = ["LOW", "MODERATE", "HIGH", "IMMINENT"] as const;
type RiskLevel = (typeof RISK_ORDER)[number];

function isValidRiskLevel(value: string): value is RiskLevel {
	return RISK_ORDER.includes(value as RiskLevel);
}

function isRiskAbove(actual: string, threshold: string): boolean {
	if (!isValidRiskLevel(actual) || !isValidRiskLevel(threshold)) return false;
	const actualIdx = RISK_ORDER.indexOf(actual);
	const thresholdIdx = RISK_ORDER.indexOf(threshold);
	return actualIdx >= thresholdIdx;
}
