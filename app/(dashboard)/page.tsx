"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import { useLocale } from "../i18n/locale-provider";
import type { AircraftRow, DashboardStats, FetchState } from "./_types/dashboard";
import { Card } from "../_shared/layout/card";
import { Alert } from "../_shared/ui/alert";
import { EmptyState } from "../_shared/layout/empty-state";
import { SkeletonCard, SkeletonTable } from "../_shared/ui/skeleton";
import { StatusDot } from "../_shared/ui/status-dot";
import { LocaleSwitcher } from "./_components/locale-switcher";
import { FilterBar } from "./_components/filter-bar";
import { AircraftTable } from "./_components/aircraft-table";

const AircraftMap = dynamic(() => import("./_components/aircraft-map"), {
	ssr: false,
	loading: () => <MapLoadingFallback />,
});

// ─── Page Component ──────────────────────────────────

export default function DashboardPage() {
	const { t, locale, setLocale, supportedLocales } = useLocale();
	const [aircraft, setAircraft] = useState<AircraftRow[]>([]);
	const [stats, setStats] = useState<DashboardStats | null>(null);
	const [fetchState, setFetchState] = useState<FetchState>("idle");
	const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
		() => aircraft.some((ac) => ac.last_seen_lat != null && ac.last_seen_lon != null),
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
				fetch(`/api/aircraft?${params}`),
				fetch("/api/stats"),
			]);

			await assertResponse(acRes, "Aircraft");
			await assertResponse(statsRes, "Stats");

			// SAFETY: API route가 { aircraft: AircraftRow[] } 형태를 반환함을 보장
			const acData = (await acRes.json()) as { aircraft?: AircraftRow[] };
			// SAFETY: API route가 DashboardStats 형태를 반환함을 보장
			const statsData = (await statsRes.json()) as DashboardStats;

			setAircraft(acData.aircraft ?? []);
			setStats(statsData);
			setFetchState("success");
		} catch (err) {
			setErrorMessage(
				err instanceof Error ? err.message : "Unknown error",
			);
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
							<StatusDot status={fetchState === "error" ? "offline" : fetchState === "loading" ? "warning" : "online"} />
							CFM56-7B:{" "}
							<strong>
								{stats.totalCfm56.toLocaleString()}
							</strong>
						</span>
					)}
				</div>
			</header>

			{stats ? (
				<div className="stats-row">
					<Card
						value={stats.totalAircraft}
						label={t.stats.totalAircraft}
					/>
					<Card value={stats.totalCfm56} label={t.stats.cfm56} />
					<Card
						value={stats.parkedCount}
						label={t.stats.parkedStored}
						variant="warning"
					/>
					<Card
						value={stats.reducingCount}
						label={t.stats.reducing}
						variant="warning"
					/>
					<Card
						value={stats.hotLeadCount}
						label={`🔥 ${t.stats.hotLeads}`}
						variant="hot"
					/>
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

			{hasGeoData && <AircraftMap aircraft={aircraft} />}

			<div className="table-container">
				{fetchState === "loading" ? (
					<SkeletonTable rows={8} />
				) : aircraft.length === 0 ? (
					<EmptyState
						title={t.empty.title}
						description={t.empty.description}
					/>
				) : (
					<AircraftTable
						aircraft={aircraft}
						t={t}
						currentYear={currentYear}
					/>
				)}
			</div>
		</div>
	);
}

// ─── Inline Micro-Components ─────────────────────────

function MapLoadingFallback() {
	const { t } = useLocale();
	return <div className="map-container loading">{t.map.loading}</div>;
}

// ─── Helpers ─────────────────────────────────────────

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
	if (filters.minParkedDays)
		params.set("minParkedDays", filters.minParkedDays);
	if (filters.ownerFilter)
		params.set("ownerCategory", filters.ownerFilter);
	if (filters.hotOnly) params.set("hotOnly", "true");
	return params;
}

async function assertResponse(res: Response, label: string): Promise<void> {
	if (res.ok) return;
	// SAFETY: 에러 응답은 { error?: string } 형태 — API route에서 보장
	const body = await res.json().catch(() => ({}));
	throw new Error(
		`${label} API ${res.status}: ${(body as { error?: string }).error ?? res.statusText}`,
	);
}

