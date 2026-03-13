/** 대시보드 전역 공유 타입 — API 응답 행과 동일 */
export interface AircraftRow {
	n_number: string;
	icao24: string | null;
	aircraft_type: string;
	engine_type: string;
	year_mfr: number;
	owner_name: string;
	owner_category: string;
	status: string;
	parked_days: number;
	last_seen_lat: number | null;
	last_seen_lon: number | null;
	is_hot_lead: number | null;
	reasons: string | null;
}

export interface DashboardStats {
	totalAircraft: number;
	totalCfm56: number;
	parkedCount: number;
	reducingCount: number;
	hotLeadCount: number;
}

export type FetchState = "idle" | "loading" | "success" | "error";
