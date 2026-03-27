#!/usr/bin/env tsx
import { scoreLeads } from "../analyzer/lead-scorer.js";
import { detectParkedAircraft } from "../analyzer/parked-detector.js";
import { analyzeAllTrends } from "../analyzer/trend-analyzer.js";
import { fetchAirworthinessDirectives } from "../batch/faa-ad.js";
/**
 * AeroFix 배치 스케줄러 (Zero-Dep)
 *
 * 사용법:
 *   pnpm scheduler                     # 기본 스케줄 (주 1회 수집 + 분석)
 *   pnpm scheduler -- --once           # 1회 즉시 실행 후 종료
 *   pnpm scheduler -- --interval 3600  # 커스텀 간격 (초 단위)
 *
 * 기본 스케줄:
 *   - FAA Registry: 7일마다
 *   - OpenSky ADS-B: 7일마다
 *   - SDR/AD: 30일마다
 *   - 분석(analyze): 매 수집 후 자동 실행
 */
import { fetchFAARegistry } from "../batch/faa-registry.js";
import { fetchSdrByYear } from "../batch/faa-sdr.js";
import { collectOpenSkySnapshots } from "../batch/opensky.js";
import { searchEetcFilings } from "../batch/sec-edgar.js";
import type { FlightTrend } from "../domain/snapshot.js";
import { discoverAssetManagers } from "../outreach/asset-manager.js";
import { dispatchColdEmail } from "../outreach/email-sender.js";
import { publishSupplyTrendReport } from "../outreach/trend-report.js";
import { closePrisma, getPrisma } from "../storage/database.js";
import { insertEetcFilings } from "../storage/eetc-repository.js";
import { insertFaaAds } from "../storage/faa-ad-repository.js";
import {
	getIcao24Map,
	getStats,
	insertSdrDefectBatch,
	insertSnapshotBatch,
	updateAircraftStatusBatch,
	upsertAircraftBatch,
	upsertHotLeadBatch,
} from "../storage/repository.js";

// ─── Constants ───────────────────────────────────────

const WEEKLY_MS = 7 * 24 * 60 * 60 * 1000;
const MONTHLY_MS = 30 * 24 * 60 * 60 * 1000;

// ─── CLI Args ────────────────────────────────────────

const args = process.argv.slice(2);
const isOnce = args.includes("--once");
const intervalIdx = args.indexOf("--interval");
const customIntervalSec = intervalIdx >= 0 ? Number.parseInt(args[intervalIdx + 1], 10) : 0;

// ─── State ───────────────────────────────────────────

let lastSdrRun = 0;
let lastAdRun = 0;
let lastEdgarRun = 0;

// ─── Pipeline ────────────────────────────────────────

async function runPipeline(): Promise<void> {
	const startTime = Date.now();
	const timestamp = new Date().toISOString();
	console.log(`\n${"═".repeat(50)}`);
	console.log(`  AeroFix Batch Pipeline — ${timestamp}`);
	console.log(`${"═".repeat(50)}\n`);

	getPrisma();

	try {
		await collectFaaRegistry();
		await collectOpenSky();
		await collectSdrIfDue();
		await collectAdIfDue();
		await collectEdgarIfDue();
		const hotLeads = await runAnalysis();
		await executeOutreach(hotLeads);
		await publishSaasReportIfDue();
		await printStats();
	} catch (err) {
		console.error("❌ Pipeline error:", err);
	}

	const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
	console.log(`\n✅ Pipeline 완료 (${elapsed}s)\n`);
}

async function collectFaaRegistry(): Promise<void> {
	console.log("[1/5] FAA Registry 수집...");
	const aircraft = await fetchFAARegistry();
	await upsertAircraftBatch(aircraft);
	console.log(`  ✅ ${aircraft.length}건 저장`);
}

async function collectOpenSky(): Promise<void> {
	console.log("[2/5] OpenSky ADS-B 스냅샷 수집...");
	const icao24Map = await getIcao24Map("CFM56-7B");
	if (icao24Map.size === 0) {
		console.log("  ⚠️ icao24 매핑 항공기 없음. 건너뜀.");
		return;
	}
	console.log(`  대상: ${icao24Map.size}대`);
	const snapshots = await collectOpenSkySnapshots(icao24Map);
	await insertSnapshotBatch(snapshots);
	console.log(`  ✅ ${snapshots.length}건 스냅샷 저장`);
}

async function collectSdrIfDue(): Promise<void> {
	const now = Date.now();
	if (now - lastSdrRun < MONTHLY_MS && lastSdrRun > 0) {
		console.log("[3/5] SDR — 아직 30일 미경과. 건너뜀.");
		return;
	}
	console.log("[3/5] SDR 수집...");
	const currentYear = new Date().getFullYear();
	for (const year of [currentYear - 1, currentYear]) {
		const records = await fetchSdrByYear(year);
		await insertSdrDefectBatch(records);
		console.log(`  ✅ ${year}: ${records.length}건`);
	}
	lastSdrRun = now;
}

async function collectAdIfDue(): Promise<void> {
	const now = Date.now();
	if (now - lastAdRun < MONTHLY_MS && lastAdRun > 0) {
		console.log("[4/5] AD — 아직 30일 미경과. 건너뜀.");
		return;
	}
	console.log("[4/6] FAA AD 수집...");
	const directives = await fetchAirworthinessDirectives("CFM56");
	await insertFaaAds(directives, "CFM56");
	console.log(`  ✅ ${directives.length}건 AD 저장 완료`);
	lastAdRun = now;
}

async function collectEdgarIfDue(): Promise<void> {
	const now = Date.now();
	if (now - lastEdgarRun < MONTHLY_MS && lastEdgarRun > 0) {
		console.log("[5/6] SEC EDGAR — 아직 30일 미경과. 건너뜀.");
		return;
	}
	console.log("[5/6] SEC EDGAR EETC 수집...");
	const filings = await searchEetcFilings();
	await insertEetcFilings(filings);
	console.log(`  ✅ ${filings.length}건 EETC 공시 저장`);
	lastEdgarRun = now;
}

async function runAnalysis() {
	console.log("[6/8] 분석 실행...");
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

	console.log(`  분석 완료: ${parked.length}대 중 🔥 Hot Lead ${hotLeads.length}대`);
	return hotLeads;
}

async function executeOutreach(hotLeads: { nNumber: string }[]): Promise<void> {
	console.log(`[7/8] Outreach 자동화 가동 (${hotLeads.length}건 대상)...`);
	for (const lead of hotLeads) {
		try {
			// SAFETY: Mock 데이터 흐름
			const managerId = await discoverAssetManagers("AeroFix_Mock_Owner");
			await dispatchColdEmail(managerId, lead.nNumber, "contact@example.com", "CFM56", 120);
		} catch (_err) {
			// ignore on batch iteration
		}
	}
}

let lastSaasReportRun = 0;
async function publishSaasReportIfDue(): Promise<void> {
	const now = Date.now();
	if (now - lastSaasReportRun < WEEKLY_MS && lastSaasReportRun > 0) {
		console.log("[8/8] SaaS Trend Report — 아직 7일 미경과. 건너뜀.");
		return;
	}
	console.log("[8/8] SaaS Trend Report 퍼블리싱...");
	await publishSupplyTrendReport();
	lastSaasReportRun = now;
}

async function printStats(): Promise<void> {
	const stats = await getStats();
	console.log("\n───────────────────────────────────────");
	console.log(`  항공기: ${stats.totalAircraft.toLocaleString()}`);
	console.log(`  CFM56-7B: ${stats.totalCfm56.toLocaleString()}`);
	console.log(`  파크드: ${stats.parkedCount.toLocaleString()}`);
	console.log(`  스냅샷: ${stats.snapshotCount.toLocaleString()}`);
	console.log("───────────────────────────────────────");
}

// ─── Entry Point ─────────────────────────────────────

async function start(): Promise<void> {
	if (isOnce) {
		await runPipeline();
		await closePrisma();
		return;
	}

	const intervalMs = customIntervalSec > 0 ? customIntervalSec * 1000 : WEEKLY_MS;

	console.log(`AeroFix Scheduler 시작 (간격: ${intervalMs / 1000}s)`);
	console.log("첫 실행을 즉시 시작합니다...\n");

	await runPipeline();

	const timer = setInterval(async () => {
		await runPipeline();
	}, intervalMs);

	process.on("SIGINT", () => {
		console.log("\n⏹  스케줄러 종료");
		clearInterval(timer);
		closePrisma();
		process.exit(0);
	});

	process.on("SIGTERM", () => {
		clearInterval(timer);
		closePrisma();
		process.exit(0);
	});
}

start().catch((err) => {
	console.error("❌ Scheduler error:", err);
	closePrisma();
	process.exit(1);
});
