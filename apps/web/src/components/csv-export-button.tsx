import type { AircraftRow } from "@aerofix/dto";

interface Props {
	aircraft: AircraftRow[];
	label: string;
}

const CSV_HEADERS = [
	"N-Number",
	"Type",
	"Engine",
	"Year",
	"Age",
	"Owner",
	"Category",
	"Operator",
	"Status",
	"Parked Days",
	"Est. Value",
	"Part-Out Value",
	"Lat",
	"Lon",
	"Hot Lead",
	"Reasons",
] as const;

export function CsvExportButton({ aircraft, label }: Props) {
	function handleExport() {
		const currentYear = new Date().getFullYear();
		const rows = aircraft.map((ac) => [
			ac.nNumber,
			ac.aircraftType,
			ac.engineType,
			ac.yearMfr,
			currentYear - ac.yearMfr,
			escapeCsv(ac.ownerName),
			ac.ownerCategory,
			ac.operatorName ?? "",
			ac.status,
			ac.parkedDays,
			ac.estimatedValue ?? 0,
			ac.partOutValue ?? 0,
			ac.lastSeenLat ?? "",
			ac.lastSeenLon ?? "",
			ac.hotLead?.isHotLead ? "YES" : "NO",
			ac.hotLead?.reasons ?? "",
		]);

		const csv = [CSV_HEADERS.join(","), ...rows.map((r) => r.join(","))].join("\n");

		downloadCsv(csv, `aerofix-export-${utcDateStr()}.csv`);
	}

	return (
		<button type="button" className="btn btn-secondary" onClick={handleExport}>
			📥 {label}
		</button>
	);
}

function escapeCsv(value: string): string {
	if (value.includes(",") || value.includes('"')) {
		return `"${value.replace(/"/g, '""')}"`;
	}
	return value;
}

function downloadCsv(content: string, filename: string): void {
	const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	link.click();
	URL.revokeObjectURL(url);
}

function utcDateStr(): string {
	return new Date().toISOString().split("T")[0];
}
