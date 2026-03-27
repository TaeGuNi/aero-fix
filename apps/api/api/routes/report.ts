import { Hono } from "hono";
import { generateBrokerReport, generateWeeklyReport } from "../../src/analyzer/report-generator.js";

export const reportRoute = new Hono();

reportRoute.get("/", async (c) => {
	const engine = c.req.query("engine") ?? "CFM56-7B";
	const report = await generateWeeklyReport(engine);
	return c.json(report);
});

reportRoute.get("/broker", async (c) => {
	const engine = c.req.query("engine") ?? "CFM56-7B";
	const report = await generateBrokerReport(engine);
	return c.json(report);
});
