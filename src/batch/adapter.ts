/**
 * 데이터 소스 어댑터 인터페이스.
 * OpenSky, ADSB Exchange 등 소스 교체 시 이 인터페이스만 구현.
 */
export interface AdsBAdapter {
	name: string;
	/** 특정 icao24 목록의 현재 상태를 가져온다 */
	fetchStates(icao24List: string[]): Promise<AdsBState[]>;
	/** 특정 icao24의 최근 비행 횟수를 가져온다 */
	fetchFlightCount(
		icao24: string,
		fromEpoch: number,
		toEpoch: number,
	): Promise<number>;
}

export interface AdsBState {
	icao24: string;
	callsign: string | null;
	lastContact: number;
	longitude: number | null;
	latitude: number | null;
	onGround: boolean;
	velocity: number | null;
}
