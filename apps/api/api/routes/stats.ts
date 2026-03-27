import { Hono } from "hono";
import { getDashboardStats } from "../../src/storage/repository.js";

export const statsRoute = new Hono();

statsRoute.get("/", async (c) => {
	const stats = await getDashboardStats();
	return c.json(stats);
});
