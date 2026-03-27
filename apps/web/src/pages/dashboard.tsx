import type { AircraftRow, DashboardStats } from "@aerofix/dto";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { AircraftDetailModal } from "../components/aircraft-detail-modal";
import { AircraftTable } from "../components/aircraft-table";
import { CsvExportButton } from "../components/csv-export-button";
import { FilterBar } from "../components/filter-bar";
import { LocaleSwitcher } from "../components/locale-switcher";
import { useLocale } from "../i18n/locale-provider";
import { Alert } from "../ui/alert";
import { Card } from "../ui/card";
import { EmptyState } from "../ui/empty-state";
import { SkeletonCard, SkeletonTable } from "../ui/skeleton";
import { StatusDot } from "../ui/status-dot";

const AircraftMap = lazy(() => import("../components/aircraft-map"));

type FetchState = "idle" | "loading" | "success" | "error";

const API_BASE = import.meta.env.VITE_API_URL ?? "";

export function DashboardPage() {
	const { t, locale, setLocale, supportedLocales } = useLocale();
	const [aircraft, setAircraft] = useState<AircraftRow[]>([]);
	const [stats, setStats] = useState<DashboardStats | null>(null);
	const [fetchState, setFetchState] = useState<FetchState>("idle");
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [selectedAircraft, setSelectedAircraft] = useState<AircraftRow | null>(null);

	const [statusFilter, setStatusFilter] = useState("");
	const [minAge, setMinAge] = useState("18");
	const [minParkedDays, setMinParkedDays] = useState("0");
	const [ownerFilter, setOwnerFilter] = useState("");
	const [hotOnly, setHotOnly] = useState(false);

	const applyDealPreset = useCallback(() => {
		setOwnerFilter("TRUSTEE");
		setMinAge("20");
		setMinParkedDays("0");
		setStatusFilter("");
		setHotOnly(false);
	}, []);

	const resetFilters = useCallback(() => {
		setStatusFilter("");
		setOwnerFilter("");
		setMinAge("18");
		setMinParkedDays("0");
		setHotOnly(false);
	}, []);

	const hasGeoData = useMemo(
		() => aircraft.some((ac) => ac.lastSeenLat != null && ac.lastSeenLon != null),
		[aircraft],
	);

	const fetchData = useCallback(async () => {
		setFetchState("loading");
		setErrorMessage(null);

		try {
			const params = buildQueryParams({
				statusFilter,
				minAge,
				minParkedDays,
				ownerFilter,
				hotOnly,
			});

			const [acRes, statsRes] = await Promise.all([
				fetch(`${API_BASE}/api/aircraft?${params}`),
				fetch(`${API_BASE}/api/stats`),
			]);

			await assertResponse(acRes, "Aircraft");
			await assertResponse(statsRes, "Stats");

			const acData = (await acRes.json()) as { aircraft?: AircraftRow[] };
			const statsData = (await statsRes.json()) as DashboardStats;

			setAircraft(acData.aircraft ?? []);
			setStats(statsData);
			setFetchState("success");
		} catch (err) {
			setErrorMessage(err instanceof Error ? err.message : "Unknown error");
			setFetchState("error");
		}
	}, [statusFilter, minAge, minParkedDays, ownerFilter, hotOnly]);

	useEffect(() => {
		fetchData();
	}, [fetchData]);

	const currentYear = new Date().getFullYear();

	return (
		<div className="app-container">
			<header className="header">
				<h1>
					<span>Aero</span>Fix
				</h1>
				<div className="header-controls">
					<LocaleSwitcher
						locale={locale}
						supportedLocales={supportedLocales}
						onChangeLocale={setLocale}
					/>
					{stats && (
						<span className="header-stat">
							<StatusDot
								status={
									fetchState === "error"
										? "offline"
										: fetchState === "loading"
											? "warning"
											: "online"
								}
							/>
							CFM56-7B: <strong>{stats.totalCfm56.toLocaleString()}</strong>
						</span>
					)}
				</div>
			</header>

			{stats ? (
				<div className="stats-row">
					<Card value={stats.totalAircraft} label={t.stats.totalAircraft} />
					<Card value={stats.totalCfm56} label={t.stats.cfm56} />
					<Card value={stats.parkedCount} label="Parked" variant="warning" />
					<Card value={stats.storedCount ?? 0} label="Stored" variant="danger" />
					<Card value={stats.reducingCount} label={t.stats.reducing} variant="warning" />
					<Card value={stats.hotLeadCount} label={`🔥 ${t.stats.hotLeads}`} variant="hot" />
				</div>
			) : (
				<div className="stats-row">
					<SkeletonCard />
					<SkeletonCard />
					<SkeletonCard />
					<SkeletonCard />
					<SkeletonCard />
				</div>
			)}

			<FilterBar
				t={t}
				statusFilter={statusFilter}
				ownerFilter={ownerFilter}
				minAge={minAge}
				minParkedDays={minParkedDays}
				hotOnly={hotOnly}
				resultCount={aircraft.length}
				onStatusChange={setStatusFilter}
				onOwnerChange={setOwnerFilter}
				onMinAgeChange={setMinAge}
				onMinParkedDaysChange={setMinParkedDays}
				onHotOnlyChange={setHotOnly}
				onApply={fetchData}
				onDealPreset={applyDealPreset}
				onReset={resetFilters}
			/>

			{fetchState === "error" && errorMessage && (
				<Alert
					variant="error"
					title={t.error.label}
					message={errorMessage}
					actionLabel={t.error.retry}
					onAction={fetchData}
				/>
			)}

			{hasGeoData && (
				<Suspense fallback={<div className="map-container loading">{t.map.loading}</div>}>
					<AircraftMap aircraft={aircraft} />
				</Suspense>
			)}

			{aircraft.length > 0 && (
				<div className="export-bar">
					<CsvExportButton aircraft={aircraft} label="Export CSV" />
				</div>
			)}

			<div className="table-container">
				{fetchState === "loading" ? (
					<SkeletonTable rows={8} />
				) : aircraft.length === 0 ? (
					<EmptyState title={t.empty.title} description={t.empty.description} />
				) : (
					<AircraftTable
						aircraft={aircraft}
						t={t}
						currentYear={currentYear}
						onRowClick={setSelectedAircraft}
					/>
				)}
			</div>

			{selectedAircraft && (
				<AircraftDetailModal
					aircraft={selectedAircraft}
					t={t}
					onClose={() => setSelectedAircraft(null)}
				/>
			)}
		</div>
	);
}

function buildQueryParams(filters: {
	statusFilter: string;
	minAge: string;
	minParkedDays: string;
	ownerFilter: string;
	hotOnly: boolean;
}): URLSearchParams {
	const params = new URLSearchParams();
	params.set("engine", "CFM56-7B");
	if (filters.statusFilter) params.set("status", filters.statusFilter);
	if (filters.minAge) params.set("minAge", filters.minAge);
	if (filters.minParkedDays) params.set("minParkedDays", filters.minParkedDays);
	if (filters.ownerFilter) params.set("ownerCategory", filters.ownerFilter);
	if (filters.hotOnly) params.set("hotOnly", "true");
	return params;
}

async function assertResponse(res: Response, label: string): Promise<void> {
	if (res.ok) return;
	const body = await res.json().catch(() => ({}));
	throw new Error(
		`${label} API ${res.status}: ${(body as { error?: string }).error ?? res.statusText}`,
	);
}
