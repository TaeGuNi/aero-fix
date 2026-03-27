import { Hono } from "hono";
import { getSnapshots } from "../../src/storage/repository.js";

export const snapshotsRoute = new Hono();

snapshotsRoute.get("/", async (c) => {
	const nNumber = c.req.query("nNumber");
	if (!nNumber) {
		return c.json({ error: "nNumber query parameter is required" }, 400);
	}

	const snapshots = await getSnapshots(nNumber);
	return c.json({ snapshots });
});
