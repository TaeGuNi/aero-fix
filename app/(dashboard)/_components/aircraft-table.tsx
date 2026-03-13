"use client";

import type { TranslationMap } from "../../i18n/locale-provider";
import { interpolate } from "../../i18n/locale-provider";
import type { AircraftRow } from "../_types/dashboard";

interface TableProps {
	aircraft: AircraftRow[];
	t: TranslationMap;
	currentYear: number;
}

export function AircraftTable({ aircraft, t, currentYear }: TableProps) {
	return (
		<table className="lead-table">
			<thead>
				<tr>
					<th>{t.table.nNumber}</th>
					<th>{t.table.type}</th>
					<th>{t.table.engine}</th>
					<th>{t.table.age}</th>
					<th>{t.table.owner}</th>
					<th>{t.table.category}</th>
					<th>{t.table.status}</th>
					<th>{t.table.parked}</th>
					<th>{t.table.lead}</th>
					<th>{t.table.reasons}</th>
				</tr>
			</thead>
			<tbody>
				{aircraft.map((ac) => (
					<AircraftTableRow
						key={ac.n_number}
						aircraft={ac}
						t={t}
						currentYear={currentYear}
					/>
				))}
			</tbody>
		</table>
	);
}

// ─── Reason Code → i18n Translation ─────────────────

const REASON_KEY_MAP: Record<string, { templateKey: keyof TranslationMap["reasons"]; paramName: string }> = {
	longParked: { templateKey: "longParked", paramName: "days" },
	parked: { templateKey: "parked", paramName: "days" },
	shortParked: { templateKey: "shortParked", paramName: "days" },
	ageRetirement: { templateKey: "ageRetirement", paramName: "age" },
	age: { templateKey: "age", paramName: "age" },
	boneyardNear: { templateKey: "boneyardNear", paramName: "name" },
	declining: { templateKey: "declining", paramName: "pct" },
	sdrDefects: { templateKey: "sdrDefects", paramName: "count" },
};

const REASON_SIMPLE_KEYS = new Set(["stopped", "lessor", "trustee", "finance"]);

function translateReason(code: string, t: TranslationMap): string {
	if (REASON_SIMPLE_KEYS.has(code)) {
		return t.reasons[code as keyof TranslationMap["reasons"]] ?? code;
	}

	const colonIndex = code.indexOf(":");
	if (colonIndex === -1) return code;

	const key = code.slice(0, colonIndex);
	const value = code.slice(colonIndex + 1);

	const mapping = REASON_KEY_MAP[key];
	if (!mapping) return code;

	const template = t.reasons[mapping.templateKey];
	if (!template) return code;

	return interpolate(template, { [mapping.paramName]: value });
}

// ─── Table Row ───────────────────────────────────────

function AircraftTableRow({
	aircraft: ac,
	t,
	currentYear,
}: {
	aircraft: AircraftRow;
	t: TranslationMap;
	currentYear: number;
}) {
	const age = currentYear - ac.year_mfr;
	const reasonTags =
		ac.reasons
			?.split(";")
			.filter(Boolean)
			.map((r) => r.trim()) ?? [];

	return (
		<tr className={ac.is_hot_lead ? "hot" : ""}>
			<td className="cell-mono">{ac.n_number}</td>
			<td>{ac.aircraft_type}</td>
			<td>{ac.engine_type}</td>
			<td>{age}y</td>
			<td className="cell-truncate">{ac.owner_name}</td>
			<td>
				<span className={`badge ${ac.owner_category?.toLowerCase()}`}>
					{ac.owner_category}
				</span>
			</td>
			<td>
				<span className={`badge ${ac.status?.toLowerCase()}`}>
					{ac.status}
				</span>
			</td>
			<td>{ac.parked_days > 0 ? `${ac.parked_days}d` : "-"}</td>
			<td>{ac.is_hot_lead ? "🔥" : "-"}</td>
			<td>
				{reasonTags.map((reason, i) => (
					<span key={`${ac.n_number}-r-${i}`} className="reason-tag">
						{translateReason(reason, t)}
					</span>
				))}
			</td>
		</tr>
	);
}

