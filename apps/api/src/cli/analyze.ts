#!/usr/bin/env tsx
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { analyzeDemandSignals } from "../analyzer/demand-signal.js";
import { scoreLeads } from "../analyzer/lead-scorer.js";
/**
 * AeroFix 분석 CLI
 *
 * 사용법:
 *   pnpm analyze               # 전체 분석 + Hot Lead DB 반영
 *   pnpm analyze -- --export   # CSV 내보내기 포함
 */
import { detectNewlyParked, detectParkedAircraft } from "../analyzer/parked-detector.js";
import { analyzeAllTrends } from "../analyzer/trend-analyzer.js";
import type { HotLead } from "../domain/lead.js";
import type { FlightTrend } from "../domain/snapshot.js";
import { closePrisma, getPrisma } from "../storage/database.js";
import { updateAircraftStatusBatch, upsertHotLeadBatch } from "../storage/repository.js";

const args = process.argv.slice(2);
const shouldExportCsv = args.includes("--export");

async function main() {
	console.log("═══════════════════════════════════════");
	console.log("  AeroFix — Analysis");
	console.log("═══════════════════════════════════════\n");

	getPrisma();

	const parked = await runParkedDetection();
	const newlyParked = await detectNewlyParked();
	printNewlyParked(newlyParked);

	const trends = await runTrendAnalysis();
	const { leads, hotLeads } = await runLeadScoring(parked, trends);

	// ── DB 반영 ──────────────────────────────────────
	await persistParkedStatus(parked);
	await persistHotLeads(leads);

	printHotLeadReport(hotLeads);
	await printDemandSignals();

	if (shouldExportCsv && hotLeads.length > 0) {
		exportToCsv(hotLeads);
	}

	await closePrisma();
}

async function runParkedDetection() {
	console.log("[1/4] 파크드 판정...");
	const parked = await detectParkedAircraft();
	const stored = parked.filter((p) => p.status === "STORED").length;
	const justParked = parked.filter((p) => p.status === "PARKED").length;
	const reducing = parked.filter((p) => p.status === "REDUCING").length;
	console.log(`  STORED(90d+): ${stored}  PARKED(30d+): ${justParked}  REDUCING: ${reducing}`);
	return parked;
}

function printNewlyParked(newlyParked: string[]): void {
	console.log("\n[2/4] 신규 파크드 감지...");
	console.log(`  이번 주 신규 파크드: ${newlyParked.length}대`);
	for (const n of newlyParked.slice(0, 10)) {
		console.log(`    🔴 ${n}`);
	}
	if (newlyParked.length > 10) {
		console.log(`    ... 외 ${newlyParked.length - 10}대`);
	}
}

async function runTrendAnalysis() {
	console.log("\n[3/4] 비행 추이 분석...");
	const trends = await analyzeAllTrends();
	const declining = trends.filter((t) => t.trend === "DECLINING").length;
	const stopped = trends.filter((t) => t.trend === "STOPPED").length;
	const stable = trends.length - declining - stopped;
	console.log(`  DECLINING: ${declining}  STOPPED: ${stopped}  STABLE: ${stable}`);
	return trends;
}

async function runLeadScoring(
	parked: Awaited<ReturnType<typeof detectParkedAircraft>>,
	trends: FlightTrend[],
) {
	console.log("\n[4/4] Hot Lead 필터링...");
	const trendMap = new Map<string, FlightTrend>();
	for (const t of trends) {
		trendMap.set(t.nNumber, t);
	}
	const leads = await scoreLeads(parked, trendMap);
	const hotLeads = leads.filter((l) => l.isHotLead);
	console.log(`\n  총 분석: ${parked.length}대`);
	console.log(`  🔥 Hot Leads: ${hotLeads.length}대\n`);
	return { leads, hotLeads };
}

/** 파크드 판정 결과를 aircraft 테이블에 반영 */
async function persistParkedStatus(
	parked: Awaited<ReturnType<typeof detectParkedAircraft>>,
): Promise<void> {
	const updates = parked.map((p) => ({
		nNumber: p.nNumber,
		status: p.status,
		parkedDays: p.parkedDays,
		lastSeenLat: p.lastLat,
		lastSeenLon: p.lastLon,
	}));
	await updateAircraftStatusBatch(updates);
	console.log(`  ✅ ${updates.length}대 aircraft status/parked_days DB 반영`);
}

/** Hot Lead 스코어링 결과를 hot_lead 테이블에 반영 */
async function persistHotLeads(leads: HotLead[]): Promise<void> {
	const inserts = leads.map((l) => ({
		nNumber: l.nNumber,
		isHotLead: l.isHotLead,
		dealScore: l.dealScore,
		reasons: l.reasons,
	}));
	await upsertHotLeadBatch(inserts);
	console.log(`  ✅ ${inserts.length}건 hot_lead DB 반영`);
}

function printHotLeadReport(hotLeads: HotLead[]): void {
	if (hotLeads.length === 0) return;

	console.log("───────────────────────────────────────");
	console.log("  🔥 Hot Lead 리포트");
	console.log("───────────────────────────────────────");

	for (const lead of hotLeads.slice(0, 20)) {
		console.log(`\n  ${lead.nNumber} | ${lead.aircraftType} | ${lead.engineType}`);
		console.log(`    소유자: ${lead.ownerName} (${lead.ownerCategory})`);
		console.log(
			`    기령: ${lead.age}년 | 파크드: ${lead.parkedDays}일 | 추이: ${lead.flightTrend}`,
		);
		if (lead.nearBoneyard) console.log(`    📍 Boneyard: ${lead.nearBoneyard}`);
		console.log(`    이유: ${lead.reasons.join(" / ")}`);
	}

	if (hotLeads.length > 20) {
		console.log(`\n  ... 외 ${hotLeads.length - 20}대`);
	}
}

async function printDemandSignals(): Promise<void> {
	console.log("\n───────────────────────────────────────");
	console.log("  수요 신호 (SDR 기반)");
	console.log("───────────────────────────────────────");
	const demandSignals = await analyzeDemandSignals();
	for (const d of demandSignals.slice(0, 10)) {
		console.log(`  ${d.engineType}: ${d.sdrCount12m}건 → ${d.demandLevel}`);
	}
}

function exportToCsv(leads: HotLead[]): void {
	const outDir = join(process.cwd(), "data", "reports");
	if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

	const date = new Date().toISOString().split("T")[0];
	const filePath = join(outDir, `hot_leads_${date}.csv`);

	const header = [
		"N-Number",
		"Aircraft",
		"Engine",
		"Age",
		"Owner",
		"OwnerType",
		"Status",
		"ParkedDays",
		"Lat",
		"Lon",
		"Boneyard",
		"Trend",
		"Reasons",
	].join(",");

	const rows = leads.map((l) =>
		[
			l.nNumber,
			`"${l.aircraftType}"`,
			`"${l.engineType}"`,
			l.age,
			`"${l.ownerName}"`,
			l.ownerCategory,
			l.status,
			l.parkedDays,
			l.lastLat ?? "",
			l.lastLon ?? "",
			l.nearBoneyard ?? "",
			l.flightTrend,
			`"${l.reasons.join("; ")}"`,
		].join(","),
	);

	writeFileSync(filePath, `${header}\n${rows.join("\n")}\n`, "utf-8");
	console.log(`\n📄 CSV 내보내기 완료: ${filePath}`);
}

main().catch((err) => {
	console.error("❌ Error:", err);
	closePrisma();
	process.exit(1);
});
