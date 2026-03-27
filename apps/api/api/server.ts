import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import cron from "node-cron";
import { aircraftRoute } from "./routes/aircraft.js";
import { demandRoute } from "./routes/demand.js";
import { reportRoute } from "./routes/report.js";
import { retirementRoute } from "./routes/retirement.js";
import { snapshotsRoute } from "./routes/snapshots.js";
import { statsRoute } from "./routes/stats.js";
import { runFullSync, syncRoute } from "./routes/sync.js";

// ─── App ─────────────────────────────────────────────

const app = new Hono();

app.use("*", logger());
app.use(
	"*",
	cors({
		origin: (origin) => origin,
		allowMethods: ["GET", "POST", "OPTIONS"],
		allowHeaders: ["Content-Type", "Authorization"],
	}),
);

// ─── Routes ──────────────────────────────────────────

app.route("/aircraft", aircraftRoute);
app.route("/stats", statsRoute);
app.route("/demand", demandRoute);
app.route("/report", reportRoute);
app.route("/snapshots", snapshotsRoute);
app.route("/sync", syncRoute);
app.route("/retirement", retirementRoute);

app.get("/health", (c) => c.json({ status: "ok" }));

// ─── Cron Scheduler ──────────────────────────────────
// Why: 주간 일요일 03:00 UTC 자동 수집. ENABLE_CRON=true 일 때만 활성화.

const CRON_SCHEDULE = process.env.CRON_SCHEDULE ?? "0 3 * * 0";
const isCronEnabled = process.env.ENABLE_CRON === "true";

if (isCronEnabled) {
	cron.schedule(CRON_SCHEDULE, async () => {
		console.log(`[cron] 자동 수집 시작: ${new Date().toISOString()}`);
		try {
			await runFullSync();
			console.log("[cron] 자동 수집 완료");
		} catch (err) {
			console.error("[cron] 자동 수집 실패:", err);
		}
	});
	console.log(`[cron] 스케줄 활성화: ${CRON_SCHEDULE}`);
}

// ─── Server ──────────────────────────────────────────

const PORT = Number(process.env.PORT ?? "4000");

serve({ fetch: app.fetch, port: PORT }, (info) => {
	console.log(`[api] Hono server running on http://localhost:${info.port}`);
});

export type AppType = typeof app;
