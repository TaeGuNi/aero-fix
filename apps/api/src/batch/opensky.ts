import { z } from "zod/v4";
import type { WeeklySnapshot } from "../domain/snapshot.js";
import { utcToday } from "../storage/repository.js";
import type { AdsBAdapter, AdsBState } from "./adapter.js";
import { parseCallsign } from "./operator-database.js";

const OPENSKY_BASE = "https://opensky-network.org/api";
const BATCH_SIZE = 25;
const RATE_LIMIT_MS = 200;

// ─── Zod 스키마 (Zero-Trust I/O) ─────────────────────

const OpenSkyResponseSchema = z.object({
	time: z.number(),
	states: z.union([z.array(z.array(z.unknown())), z.null()]),
});

function parseStateVector(raw: unknown[]): AdsBState | null {
	if (raw.length < 10) return null;
	const icao24 = typeof raw[0] === "string" ? raw[0] : null;
	if (!icao24) return null;

	return {
		icao24,
		callsign: typeof raw[1] === "string" ? raw[1].trim() || null : null,
		lastContact: typeof raw[4] === "number" ? raw[4] : 0,
		longitude: typeof raw[5] === "number" ? raw[5] : null,
		latitude: typeof raw[6] === "number" ? raw[6] : null,
		onGround: typeof raw[8] === "boolean" ? raw[8] : true,
		velocity: typeof raw[9] === "number" ? raw[9] : null,
	};
}

// ─── Adapter ─────────────────────────────────────────

/**
 * OpenSky Network API 어댑터.
 * 인증 없이도 사용 가능하지만, 인증 시 일일 크레딧이 10배.
 */
export class OpenSkyAdapter implements AdsBAdapter {
	name = "OpenSky";
	private auth: string | undefined;

	constructor(username?: string, password?: string) {
		if (username && password) {
			this.auth = `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
		}
	}

	async fetchStates(icao24List: string[]): Promise<AdsBState[]> {
		const results: AdsBState[] = [];

		for (let i = 0; i < icao24List.length; i += BATCH_SIZE) {
			const batch = icao24List.slice(i, i + BATCH_SIZE);
			const batchStates = await this.fetchStateBatch(batch, i);
			results.push(...batchStates);
			await sleep(RATE_LIMIT_MS);
		}

		return results;
	}

	async fetchFlightCount(icao24: string, fromEpoch: number, toEpoch: number): Promise<number> {
		const url = `${OPENSKY_BASE}/flights/aircraft?icao24=${icao24}&begin=${fromEpoch}&end=${toEpoch}`;

		try {
			const resp = await fetch(url, { headers: this.buildHeaders() });
			if (!resp.ok) return 0;
			const data = await resp.json();
			return Array.isArray(data) ? data.length : 0;
		} catch {
			return 0;
		}
	}

	private async fetchStateBatch(batch: string[], batchIndex: number): Promise<AdsBState[]> {
		const params = batch.map((id) => `icao24=${id}`).join("&");
		const url = `${OPENSKY_BASE}/states/all?${params}`;

		try {
			const resp = await fetch(url, { headers: this.buildHeaders() });
			if (!resp.ok) {
				console.warn(`[OpenSky] Batch ${batchIndex} failed: ${resp.status}`);
				return [];
			}

			const raw = await resp.json();
			const parsed = OpenSkyResponseSchema.safeParse(raw);
			if (!parsed.success) {
				console.warn(`[OpenSky] Batch ${batchIndex} invalid response schema`);
				return [];
			}

			if (!parsed.data.states) return [];

			const states: AdsBState[] = [];
			for (const s of parsed.data.states) {
				const state = parseStateVector(s);
				if (state) states.push(state);
			}
			return states;
		} catch (err) {
			console.warn(`[OpenSky] Batch ${batchIndex} error:`, err);
			return [];
		}
	}

	private buildHeaders(): Record<string, string> {
		const headers: Record<string, string> = {};
		if (this.auth) headers.Authorization = this.auth;
		return headers;
	}
}

// ─── Snapshot Collector ──────────────────────────────

/**
 * 항공기 목록에 대해 OpenSky 스냅샷을 수집하여 WeeklySnapshot 배열을 생성한다.
 *
 * flightCount는 현재 비행 여부(on_ground=false)로 0/1 기록.
 * 정확한 비행 횟수는 Phase 1에서 flights API로 보완.
 */
export async function collectOpenSkySnapshots(
	icao24ToNNumber: Map<string, string>,
	adapter?: AdsBAdapter,
): Promise<WeeklySnapshot[]> {
	const opensky = adapter ?? new OpenSkyAdapter();
	const icao24List = Array.from(icao24ToNNumber.keys());
	const today = utcToday();

	console.log(`[OpenSky] Fetching states for ${icao24List.length} aircraft...`);
	const states = await opensky.fetchStates(icao24List);
	console.log(`[OpenSky] Got ${states.length} state vectors`);

	const stateMap = new Map<string, AdsBState>();
	for (const s of states) {
		stateMap.set(s.icao24, s);
	}

	return buildSnapshots(icao24ToNNumber, stateMap, today);
}

function buildSnapshots(
	icao24ToNNumber: Map<string, string>,
	stateMap: Map<string, AdsBState>,
	snapshotDate: string,
): WeeklySnapshot[] {
	const snapshots: WeeklySnapshot[] = [];

	for (const [icao24, nNumber] of icao24ToNNumber) {
		const state = stateMap.get(icao24);
		const isCurrentlyFlying = state != null && !state.onGround;
		const parsed = state?.callsign ? parseCallsign(state.callsign) : null;

		snapshots.push({
			nNumber,
			snapshotDate,
			lastSeen: state ? new Date(state.lastContact * 1000).toISOString() : undefined,
			lastLat: state?.latitude ?? undefined,
			lastLon: state?.longitude ?? undefined,
			flightCount: isCurrentlyFlying ? 1 : 0,
			onGround: state?.onGround ?? true,
			callsign: state?.callsign ?? undefined,
			operatorIcao: parsed?.icaoCode ?? undefined,
		});
	}

	return snapshots;
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
