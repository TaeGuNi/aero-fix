import { NextResponse } from "next/server";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { getDb, getDbPath, closeDb } from "../../../src/storage/database";
import { fetchFAARegistry } from "../../../src/batch/faa-registry";
import { collectOpenSkySnapshots } from "../../../src/batch/opensky";
import { fetchSdrByYear } from "../../../src/batch/faa-sdr";
import { fetchAirworthinessDirectives } from "../../../src/batch/faa-ad";
import {
	upsertAircraftBatch,
	insertSnapshotBatch,
	insertSdrDefectBatch,
	getIcao24Map,
	upsertHotLeadBatch,
	updateAircraftStatusBatch,
} from "../../../src/storage/repository";
import { detectParkedAircraft } from "../../../src/analyzer/parked-detector";
import { analyzeAllTrends } from "../../../src/analyzer/trend-analyzer";
import { scoreLeads } from "../../../src/analyzer/lead-scorer";
import type { FlightTrend } from "../../../src/domain/snapshot";

const SYNC_SECRET = process.env.SYNC_SECRET ?? "";
const GCS_BUCKET = process.env.GCS_BUCKET ?? "";
const GCS_OBJECT_NAME = "aerofix.db.gz";

function isAuthorized(request: Request): boolean {
	if (!SYNC_SECRET) return true;
	const auth = request.headers.get("Authorization") ?? "";
	return auth === `Bearer ${SYNC_SECRET}`;
}

export async function POST(request: Request) {
	if (!isAuthorized(request)) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}

	const startTime = Date.now();
	const logs: string[] = [];

	try {
		await getDb();

		await runCollection(logs);
		await runAnalysis(logs);

		// DB를 디스크에 저장 후 GCS에 gzip 업로드
		const db = await getDb();
		db.save();
		await uploadDbToGcs(logs);

		const durationSeconds = ((Date.now() - startTime) / 1000).toFixed(1);
		logs.push(`[sync] ✅ Completed in ${durationSeconds}s`);

		return NextResponse.json({
			status: "ok",
			durationSeconds: Number(durationSeconds),
			logs,
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		logs.push(`[sync] ERROR: ${message}`);
		return NextResponse.json(
			{ status: "error", error: message, logs },
			{ status: 500 },
		);
	}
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
		logs.push(`[sync] ✅ ${snapshots.length}건 스냅샷 저장`);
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
			reasons: l.reasons,
		})),
	);

	logs.push(
		`[sync] 분석 완료: ${parked.length}대 중 🔥 Hot Lead ${hotLeads.length}대`,
	);
}

// ── GCS Upload ──────────────────────────────────

async function uploadDbToGcs(logs: string[]): Promise<void> {
	if (!GCS_BUCKET) {
		logs.push("[sync] GCS_BUCKET not set, skipping upload.");
		return;
	}

	const dbPath = getDbPath();
	const raw = readFileSync(dbPath);
	const compressed = gzipSync(raw, { level: 9 });

	const sizeMb = (compressed.length / 1024 / 1024).toFixed(1);
	logs.push(`[sync] DB gzip 압축: ${(raw.length / 1024 / 1024).toFixed(1)}MB → ${sizeMb}MB`);

	// Why: Cloud Run 환경에서는 metadata server로 액세스 토큰을 가져올 수 있다
	const token = await getAccessToken();

	const uploadUrl = `https://storage.googleapis.com/upload/storage/v1/b/${GCS_BUCKET}/o?uploadType=media&name=${GCS_OBJECT_NAME}`;
	const response = await fetch(uploadUrl, {
		method: "POST",
		headers: {
			Authorization: `Bearer ${token}`,
			"Content-Type": "application/gzip",
		},
		body: compressed,
	});

	if (!response.ok) {
		const errorText = await response.text();
		throw new Error(`GCS upload failed (${response.status}): ${errorText}`);
	}

	logs.push(`[sync] ✅ DB uploaded to gs://${GCS_BUCKET}/${GCS_OBJECT_NAME}`);
}

async function getAccessToken(): Promise<string> {
	const metadataUrl =
		"http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";
	const response = await fetch(metadataUrl, {
		headers: { "Metadata-Flavor": "Google" },
	});

	if (!response.ok) {
		throw new Error(`Metadata server token fetch failed: ${response.status}`);
	}

	const data = await response.json();
	if (
		typeof data === "object" &&
		data !== null &&
		"access_token" in data &&
		typeof (data as Record<string, unknown>).access_token === "string"
	) {
		return (data as Record<string, unknown>).access_token as string;
	}
	throw new Error("Invalid token response from metadata server");
}
