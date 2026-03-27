import { Hono } from "hono";
import { analyzeDemandSignals } from "../../src/analyzer/demand-signal.js";

export const demandRoute = new Hono();

demandRoute.get("/", async (c) => {
	const signals = await analyzeDemandSignals();
	return c.json({ signals });
});
