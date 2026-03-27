#!/usr/bin/env tsx
import { fetchAirworthinessDirectives } from "../batch/faa-ad.js";
/**
 * AeroFix 데이터 수집 CLI
 *
 * 사용법:
 *   pnpm collect              # FAA Registry + OpenSky + SDR + AD 전체 수집
 *   pnpm collect -- --faa     # FAA Registry만
 *   pnpm collect -- --opensky # OpenSky 스냅샷만
 *   pnpm collect -- --sdr     # SDR만
 *   pnpm collect -- --ad      # AD만
 */
import { fetchFAARegistry } from "../batch/faa-registry.js";
import { fetchSdrByYear } from "../batch/faa-sdr.js";
import { collectOpenSkySnapshots } from "../batch/opensky.js";
import { searchEetcFilings } from "../batch/sec-edgar.js";
import { closePrisma, getPrisma } from "../storage/database.js";
import { insertEetcFilings } from "../storage/eetc-repository.js";
import { insertFaaAds } from "../storage/faa-ad-repository.js";
import {
	getIcao24Map,
	getStats,
	insertSdrDefectBatch,
	insertSnapshotBatch,
	upsertAircraftBatch,
} from "../storage/repository.js";

const args = process.argv.slice(2);
const runAll = args.length === 0;
const runFaa = runAll || args.includes("--faa");
const runOpenSky = runAll || args.includes("--opensky");
const runSdr = runAll || args.includes("--sdr");
const runAd = runAll || args.includes("--ad");
const runEdgar = runAll || args.includes("--edgar");

async function main() {
	console.log("═══════════════════════════════════════");
	console.log("  AeroFix — Data Collection");
	console.log("═══════════════════════════════════════\n");

	getPrisma();

	if (runFaa) await collectFaaRegistry();
	if (runOpenSky) await collectOpenSky();
	if (runSdr) await collectSdr();
	if (runAd) await collectAd();
	if (runEdgar) await collectEdgar();

	await printStats();
	await closePrisma();
}

async function collectFaaRegistry(): Promise<void> {
	console.log("\n[1/3] FAA Registry 수집 시작...");
	const aircraft = await fetchFAARegistry();
	await upsertAircraftBatch(aircraft);
	console.log(`[1/3] ✅ ${aircraft.length}건 저장 완료`);
}

async function collectOpenSky(): Promise<void> {
	console.log("\n[2/3] OpenSky ADS-B 스냅샷 수집 시작...");
	const icao24Map = await getIcao24Map("CFM56-7B");

	console.log(`[2/3] CFM56-7B 항공기 ${icao24Map.size}대 대상`);

	if (icao24Map.size === 0) {
		console.log("[2/3] ⚠️ icao24 매핑된 항공기 없음. FAA Registry를 먼저 수집하세요.");
		return;
	}

	const snapshots = await collectOpenSkySnapshots(icao24Map);
	await insertSnapshotBatch(snapshots);
	console.log(`[2/3] ✅ ${snapshots.length}건 스냅샷 저장 완료`);
}

async function collectSdr(): Promise<void> {
	console.log("\n[3/4] SDR 수집 시작...");
	const currentYear = new Date().getFullYear();

	for (const year of [currentYear - 1, currentYear]) {
		const records = await fetchSdrByYear(year);
		await insertSdrDefectBatch(records);
		console.log(`[3/4] ✅ ${year}: ${records.length}건 저장 완료`);
	}
}

async function collectAd(): Promise<void> {
	console.log("\n[4/4] FAA AD 수집 시작...");
	const directives = await fetchAirworthinessDirectives("CFM56");
	await insertFaaAds(directives, "CFM56");
	console.log(`[4/4] ✅ ${directives.length}건 AD 수집 및 DB 저장 완료`);
	if (directives.length > 0) {
		const emergency = directives.filter((d) => d.isEmergency).length;
		console.log(`  긴급 AD: ${emergency}건`);
	}
}

async function collectEdgar(): Promise<void> {
	console.log("\n[5/5] SEC EDGAR (EETC) 수집 시작...");
	const filings = await searchEetcFilings();
	await insertEetcFilings(filings);
	console.log(`[5/5] ✅ ${filings.length}건 EETC 공시 저장 완료`);
}

async function printStats(): Promise<void> {
	const stats = await getStats();
	console.log("\n───────────────────────────────────────");
	console.log("  수집 결과:");
	console.log(`  총 항공기:    ${stats.totalAircraft.toLocaleString()}`);
	console.log(`  CFM56-7B:    ${stats.totalCfm56.toLocaleString()}`);
	console.log(`  파크드:      ${stats.parkedCount.toLocaleString()}`);
	console.log(`  스냅샷:      ${stats.snapshotCount.toLocaleString()}`);
	console.log("───────────────────────────────────────\n");
}

main().catch((err) => {
	console.error("❌ Error:", err);
	closePrisma();
	process.exit(1);
});
