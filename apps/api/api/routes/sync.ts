import { Hono } from "hono";
import { scoreLeads } from "../../src/analyzer/lead-scorer.js";
import { mapOperatorsFromSnapshots } from "../../src/analyzer/operator-mapper.js";
import { detectParkedAircraft } from "../../src/analyzer/parked-detector.js";
import { analyzeAllTrends } from "../../src/analyzer/trend-analyzer.js";
import { fetchAirworthinessDirectives } from "../../src/batch/faa-ad.js";
import { fetchFAARegistry } from "../../src/batch/faa-registry.js";
import { fetchSdrByYear } from "../../src/batch/faa-sdr.js";
import { collectOpenSkySnapshots } from "../../src/batch/opensky.js";
import type { FlightTrend } from "../../src/domain/snapshot.js";
import {
	getIcao24Map,
	insertSdrDefectBatch,
	insertSnapshotBatch,
	updateAircraftStatusBatch,
	upsertAircraftBatch,
	upsertHotLeadBatch,
} from "../../src/storage/repository.js";

const SYNC_SECRET = process.env.SYNC_SECRET ?? "";
export const syncRoute = new Hono();

syncRoute.post("/", async (c) => {
	if (SYNC_SECRET) {
		const auth = c.req.header("Authorization") ?? "";
		if (auth !== `Bearer ${SYNC_SECRET}`) {
			return c.json({ error: "Unauthorized" }, 401);
		}
	}

	const startTime = Date.now();
	const logs: string[] = [];

	try {
		await runCollection(logs);
		await runAnalysis(logs);

		const durationSeconds = ((Date.now() - startTime) / 1000).toFixed(1);
		logs.push(`[sync] ✅ Completed in ${durationSeconds}s`);

		return c.json({
			status: "ok",
			durationSeconds: Number(durationSeconds),
			logs,
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		logs.push(`[sync] ERROR: ${message}`);
		return c.json({ status: "error", error: message, logs }, 500);
	}
});

// ── Public: Cron에서 호출 가능 ─────────────────

export async function runFullSync(): Promise<void> {
	const logs: string[] = [];
	await runCollection(logs);
	await runAnalysis(logs);
	for (const log of logs) console.log(log);
}

// ── Collection ──────────────────────────────────

async function runCollection(logs: string[]): Promise<void> {
	logs.push("[sync] FAA Registry 수집...");
	const aircraft = await fetchFAARegistry();
	await upsertAircraftBatch(aircraft);
	logs.push(`[sync] ✅ ${aircraft.length}건 항공기 저장`);

	logs.push("[sync] OpenSky ADS-B 수집...");
	const icao24Map = await getIcao24Map("CFM56-7B");
	if (icao24Map.size > 0) {
		const snapshots = await collectOpenSkySnapshots(icao24Map);
		await insertSnapshotBatch(snapshots);

		const mappedCount = await mapOperatorsFromSnapshots(snapshots);
		logs.push(`[sync] ✅ ${snapshots.length}건 스냅샷 저장, ${mappedCount}건 운항사 매핑`);
	} else {
		logs.push("[sync] ⚠️ icao24 매핑 없음, OpenSky 건너뜀");
	}

	logs.push("[sync] SDR 수집...");
	const currentYear = new Date().getFullYear();
	for (const year of [currentYear - 1, currentYear]) {
		const records = await fetchSdrByYear(year);
		await insertSdrDefectBatch(records);
		logs.push(`[sync] ✅ ${year}: ${records.length}건 SDR`);
	}

	logs.push("[sync] AD 수집...");
	const directives = await fetchAirworthinessDirectives("CFM56");
	logs.push(`[sync] ✅ ${directives.length}건 AD`);
}

// ── Analysis ────────────────────────────────────

async function runAnalysis(logs: string[]): Promise<void> {
	logs.push("[sync] 분석 실행...");
	const parked = await detectParkedAircraft();
	const trends = await analyzeAllTrends();
	const trendMap = new Map<string, FlightTrend>();
	for (const t of trends) trendMap.set(t.nNumber, t);

	const leads = await scoreLeads(parked, trendMap);
	const hotLeads = leads.filter((l) => l.isHotLead);

	await updateAircraftStatusBatch(
		parked.map((p) => ({
			nNumber: p.nNumber,
			status: p.status,
			parkedDays: p.parkedDays,
			lastSeenLat: p.lastLat,
			lastSeenLon: p.lastLon,
		})),
	);

	await upsertHotLeadBatch(
		leads.map((l) => ({
			nNumber: l.nNumber,
			isHotLead: l.isHotLead,
			dealScore: l.dealScore,
			reasons: l.reasons,
		})),
	);

	logs.push(`[sync] 분석 완료: ${parked.length}대 중 🔥 Hot Lead ${hotLeads.length}대`);
}
