import type { Aircraft, AircraftQuery, AircraftWithLead } from "../domain/aircraft.js";
import type { Operator } from "../domain/operator.js";
import type { WeeklySnapshot } from "../domain/snapshot.js";
import { getPrisma } from "./database.js";

// ─── UTC 날짜 유틸 ────────────────────────────────────

export function utcNow(): string {
	return new Date().toISOString();
}

export function utcToday(): string {
	return new Date().toISOString().split("T")[0];
}

// ─── Aircraft CRUD ────────────────────────────────────

const BATCH_SIZE = 100;

export async function upsertAircraftBatch(aircraftList: Aircraft[]): Promise<void> {
	const prisma = getPrisma();

	for (let i = 0; i < aircraftList.length; i += BATCH_SIZE) {
		const batch = aircraftList.slice(i, i + BATCH_SIZE);
		await bulkUpsertAircraft(prisma, batch);
	}
}

// Why: Prisma $transaction(N upsert) 방식은 N건 각각 SELECT+INSERT를 생성하여 메모리 폭발.
// 단일 INSERT ... ON CONFLICT SQL로 처리하면 메모리 O(batch) 로 제한.
async function bulkUpsertAircraft(
	prisma: ReturnType<typeof getPrisma>,
	batch: Aircraft[],
): Promise<void> {
	if (batch.length === 0) return;

	const values = batch.map(
		(a) =>
			`(${escapeSql(a.nNumber)}, ${escapeSql(a.icao24)}, ${escapeSql(a.aircraftType)}, ${escapeSql(a.engineType)}, ${a.yearMfr}, ${a.age}, ${escapeSql(a.ownerName)}, ${escapeSql(a.ownerCategory)}, ${escapeSql(a.ownerCity)}, ${escapeSql(a.ownerState)}, ${escapeSql(a.status)}, ${a.parkedDays}, ${escapeSql(a.lastUpdated)})`,
	);

	const sql = `
		INSERT INTO aircraft (n_number, icao24, aircraft_type, engine_type, year_mfr, age, owner_name, owner_category, owner_city, owner_state, status, parked_days, last_updated)
		VALUES ${values.join(",\n")}
		ON CONFLICT (n_number) DO UPDATE SET
			icao24 = EXCLUDED.icao24,
			aircraft_type = EXCLUDED.aircraft_type,
			engine_type = EXCLUDED.engine_type,
			owner_name = EXCLUDED.owner_name,
			owner_category = EXCLUDED.owner_category,
			owner_city = EXCLUDED.owner_city,
			owner_state = EXCLUDED.owner_state,
			status = EXCLUDED.status,
			parked_days = EXCLUDED.parked_days,
			last_updated = EXCLUDED.last_updated
	`;

	await prisma.$executeRawUnsafe(sql);
}

function escapeSql(value: string | undefined): string {
	if (value == null) return "NULL";
	return `'${value.replace(/'/g, "''")}'`;
}

export async function getAircraftByEngine(engineType: string): Promise<Aircraft[]> {
	const prisma = getPrisma();
	const rows = await prisma.aircraft.findMany({
		where: { engineType: { contains: engineType } },
	});
	return rows.map(rowToAircraft);
}

export async function getAllAircraft(): Promise<Aircraft[]> {
	const prisma = getPrisma();
	const rows = await prisma.aircraft.findMany();
	return rows.map(rowToAircraft);
}

// ─── Aircraft 필터 쿼리 ──────────────────────────────

export async function findAircraftWithLeads(
	filters: AircraftQuery,
): Promise<{ data: AircraftWithLead[]; nextCursor: string | null; hasMore: boolean }> {
	const prisma = getPrisma();
	const currentYear = new Date().getFullYear();

	const rows = await prisma.aircraft.findMany({
		where: {
			...(filters.engine && {
				engineType: { contains: filters.engine },
			}),
			...(filters.status && { status: filters.status }),
			...(filters.minAge &&
				filters.minAge > 0 && {
					yearMfr: { lte: currentYear - filters.minAge },
				}),
			...(filters.minParkedDays &&
				filters.minParkedDays > 0 && {
					parkedDays: { gte: filters.minParkedDays },
				}),
			...(filters.ownerCategory && {
				ownerCategory: filters.ownerCategory,
			}),
			...(filters.operatorIcao && {
				operatorIcao: filters.operatorIcao,
			}),
			...(filters.hotOnly && {
				hotLead: { isHotLead: true },
			}),
		},
		include: { hotLead: true },
		orderBy: [{ parkedDays: "desc" }, { nNumber: "asc" }],
		take: filters.limit + 1,
		...(filters.cursor && {
			cursor: { nNumber: filters.cursor },
			skip: 1,
		}),
	});

	const hasMore = rows.length > filters.limit;
	const page = hasMore ? rows.slice(0, filters.limit) : rows;
	const nextCursor = hasMore ? page[page.length - 1].nNumber : null;

	return {
		data: page.map((r) => rowToAircraftWithLead(r as PrismaAircraftWithLead)),
		nextCursor,
		hasMore,
	};
}

export async function getDashboardStats(): Promise<{
	totalAircraft: number;
	totalCfm56: number;
	parkedCount: number;
	storedCount: number;
	reducingCount: number;
	hotLeadCount: number;
}> {
	const prisma = getPrisma();

	const [totalAircraft, totalCfm56, parkedCount, storedCount, reducingCount, hotLeadCount] =
		await Promise.all([
			prisma.aircraft.count(),
			prisma.aircraft.count({
				where: { engineType: { contains: "CFM56-7B" } },
			}),
			prisma.aircraft.count({
				where: { status: "PARKED" },
			}),
			prisma.aircraft.count({
				where: { status: "STORED" },
			}),
			prisma.aircraft.count({ where: { status: "REDUCING" } }),
			prisma.hotLead.count({ where: { isHotLead: true } }),
		]);

	return { totalAircraft, totalCfm56, parkedCount, storedCount, reducingCount, hotLeadCount };
}

// ─── Weekly Snapshot CRUD ─────────────────────────────

export async function insertSnapshotBatch(snapshots: WeeklySnapshot[]): Promise<void> {
	const prisma = getPrisma();

	for (let i = 0; i < snapshots.length; i += BATCH_SIZE) {
		const batch = snapshots.slice(i, i + BATCH_SIZE);
		await prisma.$transaction(
			batch.map((s) =>
				prisma.weeklySnapshot.upsert({
					where: {
						nNumber_snapshotDate: {
							nNumber: s.nNumber,
							snapshotDate: s.snapshotDate,
						},
					},
					create: {
						nNumber: s.nNumber,
						snapshotDate: s.snapshotDate,
						lastSeen: s.lastSeen ?? null,
						lastLat: s.lastLat ?? null,
						lastLon: s.lastLon ?? null,
						flightCount: s.flightCount,
						onGround: s.onGround,
						callsign: s.callsign ?? null,
						operatorIcao: s.operatorIcao ?? null,
					},
					update: {
						lastSeen: s.lastSeen ?? null,
						lastLat: s.lastLat ?? null,
						lastLon: s.lastLon ?? null,
						flightCount: s.flightCount,
						onGround: s.onGround,
						callsign: s.callsign ?? null,
						operatorIcao: s.operatorIcao ?? null,
					},
				}),
			),
		);
	}
}

export async function getSnapshots(nNumber: string, limit = 12): Promise<WeeklySnapshot[]> {
	const prisma = getPrisma();
	const rows = await prisma.weeklySnapshot.findMany({
		where: { nNumber },
		orderBy: { snapshotDate: "desc" },
		take: limit,
	});
	return rows.map(rowToSnapshot);
}

export async function getLatestSnapshotDate(): Promise<string | null> {
	const prisma = getPrisma();
	const row = await prisma.weeklySnapshot.findFirst({
		orderBy: { snapshotDate: "desc" },
		select: { snapshotDate: true },
	});
	return row?.snapshotDate ?? null;
}

// ─── SDR CRUD ─────────────────────────────────────────

export async function insertSdrDefectBatch(
	defects: {
		engineType: string;
		reportDate: string;
		defectDesc: string;
		partName: string;
		aircraftType?: string;
	}[],
): Promise<void> {
	const prisma = getPrisma();

	for (let i = 0; i < defects.length; i += BATCH_SIZE) {
		const batch = defects.slice(i, i + BATCH_SIZE);
		// Why: Prisma createMany with skipDuplicates = INSERT ON CONFLICT DO NOTHING
		await prisma.sdrDefect.createMany({
			data: batch.map((d) => ({
				engineType: d.engineType,
				reportDate: d.reportDate ?? null,
				defectDesc: d.defectDesc ?? null,
				partName: d.partName ?? null,
				aircraftType: d.aircraftType ?? null,
			})),
			skipDuplicates: true,
		});
	}
}

export async function getSdrCountByEngine(engineType: string, months = 12): Promise<number> {
	const prisma = getPrisma();
	const cutoff = new Date();
	cutoff.setMonth(cutoff.getMonth() - months);

	return prisma.sdrDefect.count({
		where: {
			engineType: { contains: engineType },
			reportDate: { gte: cutoff.toISOString().split("T")[0] },
		},
	});
}

export async function getIcao24Map(engineFilter: string): Promise<Map<string, string>> {
	const prisma = getPrisma();
	const rows = await prisma.aircraft.findMany({
		where: {
			engineType: { contains: engineFilter },
			icao24: { not: null },
		},
		select: { nNumber: true, icao24: true },
	});

	const map = new Map<string, string>();
	for (const r of rows) {
		if (r.icao24) map.set(r.icao24, r.nNumber);
	}
	return map;
}

// ─── Hot Lead 저장 ────────────────────────────────────

interface HotLeadInsert {
	nNumber: string;
	isHotLead: boolean;
	dealScore: number;
	reasons: string[];
}

export async function upsertHotLeadBatch(leads: HotLeadInsert[]): Promise<void> {
	const prisma = getPrisma();

	for (let i = 0; i < leads.length; i += BATCH_SIZE) {
		const batch = leads.slice(i, i + BATCH_SIZE);
		await prisma.$transaction(
			batch.map((lead) =>
				prisma.hotLead.upsert({
					where: { nNumber: lead.nNumber },
					create: {
						nNumber: lead.nNumber,
						isHotLead: lead.isHotLead,
						dealScore: lead.dealScore,
						reasons: lead.reasons.join("; "),
					},
					update: {
						isHotLead: lead.isHotLead,
						dealScore: lead.dealScore,
						reasons: lead.reasons.join("; "),
					},
				}),
			),
		);
	}
}

// ─── Aircraft 상태 일괄 업데이트 ──────────────────────

interface AircraftStatusUpdate {
	nNumber: string;
	status: string;
	parkedDays: number;
	lastSeenLat?: number | null;
	lastSeenLon?: number | null;
}

export async function updateAircraftStatusBatch(updates: AircraftStatusUpdate[]): Promise<void> {
	const prisma = getPrisma();

	for (let i = 0; i < updates.length; i += BATCH_SIZE) {
		const batch = updates.slice(i, i + BATCH_SIZE);
		await prisma.$transaction(
			batch.map((u) =>
				prisma.aircraft.update({
					where: { nNumber: u.nNumber },
					data: {
						status: u.status,
						parkedDays: u.parkedDays,
						...(u.lastSeenLat != null && { lastSeenLat: u.lastSeenLat }),
						...(u.lastSeenLon != null && { lastSeenLon: u.lastSeenLon }),
					},
				}),
			),
		);
	}
}

// ─── Operator CRUD ────────────────────────────────────

export async function upsertOperatorBatch(operators: Operator[]): Promise<void> {
	const prisma = getPrisma();

	for (let i = 0; i < operators.length; i += BATCH_SIZE) {
		const batch = operators.slice(i, i + BATCH_SIZE);
		await prisma.$transaction(
			batch.map((op) =>
				prisma.operator.upsert({
					where: { icaoCode: op.icaoCode },
					create: {
						icaoCode: op.icaoCode,
						iataCode: op.iataCode ?? null,
						name: op.name,
						callsign: op.callsign ?? null,
						country: op.country ?? null,
						isActive: op.isActive,
					},
					update: {
						iataCode: op.iataCode ?? null,
						name: op.name,
						callsign: op.callsign ?? null,
						country: op.country ?? null,
						isActive: op.isActive,
					},
				}),
			),
		);
	}
}

export async function updateAircraftOperator(
	nNumber: string,
	operatorIcao: string,
	operatorIata: string | undefined,
	operatorName: string,
	operatorCountry: string | undefined,
): Promise<void> {
	const prisma = getPrisma();
	await prisma.aircraft.update({
		where: { nNumber },
		data: { operatorIcao, operatorIata, operatorName, operatorCountry },
	});
}

// ─── 통계 (CLI용) ─────────────────────────────────────

export async function getStats(): Promise<{
	totalAircraft: number;
	totalCfm56: number;
	parkedCount: number;
	snapshotCount: number;
}> {
	const prisma = getPrisma();

	const [totalAircraft, totalCfm56, parkedCount, snapshotCount] = await Promise.all([
		prisma.aircraft.count(),
		prisma.aircraft.count({
			where: { engineType: { contains: "CFM56-7B" } },
		}),
		prisma.aircraft.count({
			where: { status: { in: ["PARKED", "STORED"] } },
		}),
		prisma.weeklySnapshot.count(),
	]);

	return { totalAircraft, totalCfm56, parkedCount, snapshotCount };
}

// ─── Row → Domain 변환 ───────────────────────────────

type PrismaAircraft = Awaited<ReturnType<ReturnType<typeof getPrisma>["aircraft"]["findFirst"]>>;

function rowToAircraft(r: NonNullable<PrismaAircraft>): Aircraft {
	return {
		nNumber: r.nNumber,
		icao24: r.icao24 ?? undefined,
		aircraftType: r.aircraftType,
		engineType: r.engineType,
		yearMfr: r.yearMfr,
		age: r.age,
		ownerName: r.ownerName,
		// SAFETY: Prisma로 INSERT 시 OwnerCategoryEnum 값만 저장됨
		ownerCategory: r.ownerCategory as Aircraft["ownerCategory"],
		ownerCity: r.ownerCity ?? undefined,
		ownerState: r.ownerState ?? undefined,
		// SAFETY: Prisma로 INSERT 시 AircraftStatusEnum 값만 저장됨
		status: r.status as Aircraft["status"],
		parkedDays: r.parkedDays,
		lastSeenLat: r.lastSeenLat ?? undefined,
		lastSeenLon: r.lastSeenLon ?? undefined,
		lastSeenDate: r.lastSeenDate ?? undefined,
		lastUpdated: r.lastUpdated,
	};
}

type PrismaSnapshot = Awaited<
	ReturnType<ReturnType<typeof getPrisma>["weeklySnapshot"]["findFirst"]>
>;

function rowToSnapshot(r: NonNullable<PrismaSnapshot>): WeeklySnapshot {
	return {
		nNumber: r.nNumber,
		snapshotDate: r.snapshotDate,
		lastSeen: r.lastSeen ?? undefined,
		lastLat: r.lastLat ?? undefined,
		lastLon: r.lastLon ?? undefined,
		flightCount: r.flightCount,
		onGround: r.onGround,
		callsign: r.callsign ?? undefined,
		operatorIcao: r.operatorIcao ?? undefined,
	};
}

export type PrismaAircraftWithLead = NonNullable<PrismaAircraft> & {
	hotLead: {
		isHotLead: boolean;
		reasons: string | null;
		contactFound: boolean;
		emailSent: boolean;
		response: string;
	} | null;
};

export function rowToAircraftWithLead(r: PrismaAircraftWithLead): AircraftWithLead {
	const base = rowToAircraft(r);
	return {
		...base,
		operatorIcao: r.operatorIcao ?? undefined,
		operatorIata: r.operatorIata ?? undefined,
		operatorName: r.operatorName ?? undefined,
		operatorCountry: r.operatorCountry ?? undefined,
		hotLead: r.hotLead
			? {
					isHotLead: r.hotLead.isHotLead,
					reasons: r.hotLead.reasons,
					contactFound: r.hotLead.contactFound,
					emailSent: r.hotLead.emailSent,
					response: r.hotLead.response,
				}
			: null,
	};
}
