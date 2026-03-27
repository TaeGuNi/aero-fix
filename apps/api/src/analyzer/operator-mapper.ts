import { parseCallsign, resolveOperatorByIcao } from "../batch/operator-database.js";
import type { WeeklySnapshot } from "../domain/snapshot.js";
import { updateAircraftOperator } from "../storage/repository.js";

/**
 * 스냅샷의 callsign에서 운항사를 식별하고 aircraft 테이블을 업데이트한다.
 *
 * 데이터 흐름:
 * callsign "KAL411" → parseCallsign → icaoCode "KAL"
 * → resolveOperatorByIcao → Korean Air (KE)
 * → updateAircraftOperator
 */
export async function mapOperatorsFromSnapshots(snapshots: WeeklySnapshot[]): Promise<number> {
	const operatorUpdates = buildOperatorUpdates(snapshots);
	let mappedCount = 0;

	for (const [nNumber, icaoCode] of operatorUpdates) {
		const operator = resolveOperatorByIcao(icaoCode);
		if (!operator) continue;

		await updateAircraftOperator(
			nNumber,
			operator.icaoCode,
			operator.iataCode,
			operator.name,
			operator.country,
		);
		mappedCount++;
	}

	return mappedCount;
}

/** 스냅샷에서 N번호 → ICAO 코드 매핑 추출. 중복 제거. */
function buildOperatorUpdates(snapshots: WeeklySnapshot[]): Map<string, string> {
	const nNumberToIcao = new Map<string, string>();

	for (const snapshot of snapshots) {
		if (!snapshot.callsign) continue;

		const parsed = parseCallsign(snapshot.callsign);
		if (!parsed) continue;

		nNumberToIcao.set(snapshot.nNumber, parsed.icaoCode);
	}

	return nNumberToIcao;
}
