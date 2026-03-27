import { Hono } from "hono";
import { getEnrichedAircraftList } from "../../src/analyzer/aircraft-service.js";
import { AircraftQuerySchema } from "../../src/domain/aircraft.js";

export const aircraftRoute = new Hono();

aircraftRoute.get("/", async (c) => {
	const parsed = AircraftQuerySchema.safeParse(c.req.query());
	if (!parsed.success) {
		return c.json({ error: "Invalid query parameters", details: parsed.error.format() }, 400);
	}

	const result = await getEnrichedAircraftList(parsed.data);
	return c.json(result);
});
