"use client";

import { useEffect, useRef } from "react";
import { useLocale } from "../../i18n/locale-provider";
import type { AircraftRow } from "../_types/dashboard";

interface Props {
	aircraft: AircraftRow[];
}


export default function AircraftMap({ aircraft }: Props) {
	const { t } = useLocale();
	const mapRef = useRef<HTMLDivElement>(null);
	const leafletMap = useRef<L.Map | null>(null);
	const markersRef = useRef<L.LayerGroup | null>(null);

	useEffect(() => {
		if (!mapRef.current) return;

		let cancelled = false;

		import("leaflet").then((L) => {
			if (cancelled || !mapRef.current) return;

			// DOM 요소에 이미 Leaflet이 바인딩된 경우 방어
			// SAFETY: Leaflet 내부 프로퍼티 존재 여부로 중복 검사
			const container = mapRef.current as HTMLDivElement & { _leaflet_id?: number };
			if (container._leaflet_id != null) return;

			const map = L.map(mapRef.current, {
				center: [39.0, -98.0],
				zoom: 4,
				zoomControl: true,
			});

			L.tileLayer(
				"https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
				{
					attribution:
						'&copy; <a href="https://carto.com/">CARTO</a>',
					maxZoom: 19,
				},
			).addTo(map);

			leafletMap.current = map;
			markersRef.current = L.layerGroup().addTo(map);
		});

		return () => {
			cancelled = true;
			if (leafletMap.current) {
				leafletMap.current.remove();
				leafletMap.current = null;
				markersRef.current = null;
			}
		};
	}, []);

	useEffect(() => {
		if (!leafletMap.current || !markersRef.current) return;

		import("leaflet").then((L) => {
			const markers = markersRef.current!;
			markers.clearLayers();

			const currentYear = new Date().getFullYear();

			for (const ac of aircraft) {
				if (ac.last_seen_lat == null || ac.last_seen_lon == null) continue;

				const isHot = ac.is_hot_lead === 1;
				const age = currentYear - ac.year_mfr;

				const marker = L.circleMarker(
					[ac.last_seen_lat, ac.last_seen_lon],
					{
						radius: isHot ? 8 : 5,
						fillColor: resolveMarkerColor(isHot, ac.status),
						color: isHot
							? "#fff"
							: resolveMarkerColor(false, ac.status),
						weight: isHot ? 2 : 1,
						fillOpacity: 0.8,
					},
				);

				marker.bindPopup(
					buildPopupHtml(ac, age, isHot, t),
				);
				markers.addLayer(marker);
			}
		});
	}, [aircraft, t]);

	return <div ref={mapRef} className="map-container" />;
}

function resolveMarkerColor(isHot: boolean, status: string): string {
	if (isHot) return "#f97316";
	if (status === "STORED") return "#ef4444";
	if (status === "PARKED") return "#eab308";
	if (status === "REDUCING") return "#fb923c";
	return "#22c55e";
}

function buildPopupHtml(
	ac: AircraftRow,
	age: number,
	isHot: boolean,
	t: ReturnType<typeof useLocale>["t"],
): string {
	const hotBadge = isHot
		? ` <span style="color: #f97316;">🔥 ${t.stats.hotLeads}</span>`
		: "";

	return `
		<div style="font-family: Inter, sans-serif; font-size: 13px; min-width: 200px;">
			<strong style="font-size: 14px;">${ac.n_number}</strong>${hotBadge}<br/>
			<span style="color: #888;">${ac.aircraft_type} · ${ac.engine_type}</span>
			<hr style="margin: 6px 0; border: none; border-top: 1px solid #ddd;"/>
			<b>${t.table.owner}:</b> ${ac.owner_name} (${ac.owner_category})<br/>
			<b>${t.table.age}:</b> ${age}<br/>
			<b>${t.table.status}:</b> ${ac.status}<br/>
			<b>${t.table.parked}:</b> ${ac.parked_days}
		</div>
	`;
}
