import type { AircraftRow } from "@aerofix/dto";
import type { TranslationMap } from "../i18n/locale-provider";
import { interpolate } from "../i18n/locale-provider";

interface TableProps {
	aircraft: AircraftRow[];
	t: TranslationMap;
	currentYear: number;
	onRowClick?: (aircraft: AircraftRow) => void;
}

export function AircraftTable({ aircraft, t, currentYear, onRowClick }: TableProps) {
	return (
		<table className="lead-table">
			<thead>
				<tr>
					<th>{t.table.nNumber}</th>
					<th>{t.table.type}</th>
					<th>Variant</th>
					<th>{t.table.age}</th>
					<th>{t.table.owner}</th>
					<th>{t.table.category}</th>
					<th>{t.table.status}</th>
					<th>{t.table.parked}</th>
					<th>Score</th>
					<th>Urgency</th>
					<th>Monthly Cost</th>
					<th>EETC Value</th>
					<th>{t.table.value}</th>
					<th>Part-out</th>
					<th>{t.table.reasons}</th>
				</tr>
			</thead>
			<tbody>
				{aircraft.map((ac) => (
					<AircraftTableRow
						key={ac.nNumber}
						aircraft={ac}
						t={t}
						currentYear={currentYear}
						onClick={onRowClick}
					/>
				))}
			</tbody>
		</table>
	);
}

const REASON_KEY_MAP: Record<
	string,
	{ templateKey: keyof TranslationMap["reasons"]; paramName: string }
> = {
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

const MILLION = 1_000_000;

function formatUsdCompact(value: number | undefined): string {
	if (!value || value === 0) return "-";
	if (value >= MILLION) return `$${(value / MILLION).toFixed(1)}M`;
	return `$${(value / 1000).toFixed(0)}K`;
}

const SCORE_HIGH = 60;
const SCORE_MID = 40;

function scoreClass(score: number | null | undefined): string {
	if (score == null) return "score-none";
	if (score >= SCORE_HIGH) return "score-hot";
	if (score >= SCORE_MID) return "score-warm";
	return "score-cold";
}

function extractVariant(engineType: string): string {
	const match = engineType.match(/CFM56-\S+/i);
	return match?.[0] ?? engineType.split(" ").pop() ?? engineType;
}

function AircraftTableRow({
	aircraft: ac,
	t,
	currentYear,
	onClick,
}: {
	aircraft: AircraftRow;
	t: TranslationMap;
	currentYear: number;
	onClick?: (aircraft: AircraftRow) => void;
}) {
	const age = currentYear - ac.yearMfr;
	const reasons = ac.hotLead?.reasons;
	const reasonTags =
		reasons
			?.split(";")
			.filter(Boolean)
			.map((r) => r.trim()) ?? [];
	const dealScore = ac.hotLead?.dealScore ?? null;
	const variant = ac.valuationVariant ?? extractVariant(ac.engineType);
	const engineVal = ac.partOutBreakdown?.engineValue;

	const urgencyLevel = ac.urgency?.level;
	const monthlyBleeding = ac.inactionCost?.totalMonthlyBleeding;
	const eetcVal = ac.eetcBenchmark;

	return (
		<tr className={ac.hotLead?.isHotLead ? "hot" : ""} onClick={() => onClick?.(ac)}>
			<td className="cell-mono">{ac.nNumber}</td>
			<td className="cell-truncate">{ac.aircraftType}</td>
			<td className="cell-mono">{variant}</td>
			<td>{age}y</td>
			<td className="cell-truncate">{ac.ownerName}</td>
			<td>
				<span className={`badge ${ac.ownerCategory?.toLowerCase()}`}>{ac.ownerCategory}</span>
			</td>
			<td>
				<span className={`badge ${ac.status?.toLowerCase()}`}>{ac.status}</span>
			</td>
			<td>{ac.parkedDays > 0 ? `${ac.parkedDays}d` : "-"}</td>
			<td>
				<span className={`deal-score ${scoreClass(dealScore)}`}>
					{dealScore != null ? dealScore : "-"}
				</span>
			</td>
			<td>
				{urgencyLevel ? (
					<span className={`badge urgency-${urgencyLevel.toLowerCase()}`}>{urgencyLevel}</span>
				) : (
					"-"
				)}
			</td>
			<td className="cell-value bleeding">
				{monthlyBleeding ? (
					<span className="text-red">-{formatUsdCompact(monthlyBleeding)}/m</span>
				) : (
					"-"
				)}
			</td>
			<td className="cell-value">{eetcVal ? formatUsdCompact(eetcVal) : "-"}</td>
			<td className="cell-value">
				<span title={engineVal ? `Engine ×2: ${formatUsdCompact(engineVal)}` : ""}>
					{formatUsdCompact(ac.estimatedValue)}
				</span>
			</td>
			<td className="cell-value">{formatUsdCompact(ac.partOutBreakdown?.totalPartOutValue)}</td>
			<td>
				{reasonTags.map((reason, i) => (
					<span key={`${ac.nNumber}-r-${i}`} className="reason-tag">
						{translateReason(reason, t)}
					</span>
				))}
			</td>
		</tr>
	);
}
