import type { AircraftRow, Snapshot } from "@aerofix/dto";
import { useEffect, useState } from "react";
import {
	CartesianGrid,
	Line,
	LineChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import type { TranslationMap } from "../i18n/locale-provider";

interface Props {
	aircraft: AircraftRow;
	t: TranslationMap;
	onClose: () => void;
}

const API_BASE = import.meta.env.VITE_API_URL ?? "";
const MILLION = 1_000_000;

export function AircraftDetailModal({ aircraft: ac, t, onClose }: Props) {
	const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
	const [isLoading, setIsLoading] = useState(true);

	useEffect(() => {
		fetchSnapshots(ac.nNumber);
	}, [ac.nNumber]);

	async function fetchSnapshots(nNumber: string) {
		setIsLoading(true);
		try {
			const res = await fetch(`${API_BASE}/api/snapshots?nNumber=${nNumber}`);
			if (!res.ok) return;
			const data = (await res.json()) as { snapshots: Snapshot[] };
			setSnapshots(data.snapshots);
		} finally {
			setIsLoading(false);
		}
	}

	const chartData = snapshots.map((s) => ({
		date: s.snapshotDate.slice(5),
		flights: s.flightCount,
	}));

	const age = new Date().getFullYear() - ac.yearMfr;

	return (
		<div className="modal-overlay" onClick={onClose}>
			<div className="modal-content" onClick={(e) => e.stopPropagation()}>
				<button type="button" className="modal-close" onClick={onClose}>
					✕
				</button>

				<div className="modal-header">
					<h2>{ac.nNumber}</h2>
					{ac.hotLead?.isHotLead && <span className="hot-badge">🔥 Hot Lead</span>}
				</div>

				<div className="detail-grid">
					<DetailItem label={t.table.type} value={ac.aircraftType} />
					<DetailItem label={t.table.engine} value={ac.engineType} />
					<DetailItem label={t.table.age} value={`${age}y`} />
					<DetailItem label={t.table.owner} value={ac.ownerName} />
					<DetailItem label={t.table.operator} value={ac.operatorName ?? "-"} />
					<DetailItem label={t.table.category} value={ac.ownerCategory} />
					<DetailItem label={t.table.status} value={ac.status} />
					<DetailItem
						label={t.table.parked}
						value={ac.parkedDays > 0 ? `${ac.parkedDays}d` : "-"}
					/>
				</div>

				<div className="valuation-section">
					<h3>{t.table.value}</h3>
					<div className="valuation-grid">
						<div className="val-card">
							<span className="val-label">Market Value</span>
							<span className="val-amount">{formatUsd(ac.estimatedValue)}</span>
						</div>
						<div className="val-card">
							<span className="val-label">Part-Out Value</span>
							<span className="val-amount">{formatUsd(ac.partOutValue)}</span>
						</div>
						<div className="val-card">
							<span className="val-label">Confidence</span>
							<span className={`val-confidence ${ac.valuationConfidence?.toLowerCase()}`}>
								{ac.valuationConfidence}
							</span>
						</div>
					</div>
				</div>

				<div className="chart-section">
					<h3>Flight Activity</h3>
					{isLoading ? (
						<div className="chart-loading">Loading...</div>
					) : chartData.length > 0 ? (
						<ResponsiveContainer width="100%" height={200}>
							<LineChart data={chartData}>
								<CartesianGrid strokeDasharray="3 3" stroke="#333" />
								<XAxis dataKey="date" stroke="#888" fontSize={11} />
								<YAxis stroke="#888" fontSize={11} />
								<Tooltip
									contentStyle={{
										background: "#1a1a2e",
										border: "1px solid #333",
										borderRadius: 8,
									}}
								/>
								<Line
									type="monotone"
									dataKey="flights"
									stroke="#6366f1"
									strokeWidth={2}
									dot={{ fill: "#6366f1", r: 3 }}
								/>
							</LineChart>
						</ResponsiveContainer>
					) : (
						<div className="chart-empty">No snapshot data</div>
					)}
				</div>

				{ac.hotLead?.reasons && (
					<div className="reasons-section">
						<h3>Lead Reasons</h3>
						<div className="reason-chips">
							{ac.hotLead.reasons
								.split(";")
								.filter(Boolean)
								.map((r, i) => (
									<span key={`reason-${i}`} className="reason-chip">
										{r.trim()}
									</span>
								))}
						</div>
					</div>
				)}
			</div>
		</div>
	);
}

function DetailItem({ label, value }: { label: string; value: string }) {
	return (
		<div className="detail-item">
			<span className="detail-label">{label}</span>
			<span className="detail-value">{value}</span>
		</div>
	);
}

function formatUsd(value: number | undefined): string {
	if (!value || value === 0) return "-";
	if (value >= MILLION) return `$${(value / MILLION).toFixed(1)}M`;
	return `$${(value / 1000).toFixed(0)}K`;
}
