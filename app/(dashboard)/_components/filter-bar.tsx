"use client";

import type { TranslationMap } from "../../i18n/locale-provider";
import { interpolate } from "../../i18n/locale-provider";
import { Button } from "../../_shared/ui/button";
import { Select } from "../../_shared/ui/select";
import { Input } from "../../_shared/ui/input";

interface Props {
	t: TranslationMap;
	statusFilter: string;
	ownerFilter: string;
	minAge: string;
	minParkedDays: string;
	hotOnly: boolean;
	resultCount: number;
	onStatusChange: (v: string) => void;
	onOwnerChange: (v: string) => void;
	onMinAgeChange: (v: string) => void;
	onMinParkedDaysChange: (v: string) => void;
	onHotOnlyChange: (v: boolean) => void;
	onApply: () => void;
	onDealPreset: () => void;
	onReset: () => void;
}

export function FilterBar({
	t,
	statusFilter,
	ownerFilter,
	minAge,
	minParkedDays,
	hotOnly,
	resultCount,
	onStatusChange,
	onOwnerChange,
	onMinAgeChange,
	onMinParkedDaysChange,
	onHotOnlyChange,
	onApply,
	onDealPreset,
	onReset,
}: Props) {
	const statusOptions = [
		{ value: "ACTIVE", label: t.status.active },
		{ value: "REDUCING", label: t.status.reducing },
		{ value: "PARKED", label: t.status.parked },
		{ value: "STORED", label: t.status.stored },
		{ value: "RETIRED", label: t.status.retired },
	];

	const ownerOptions = [
		{ value: "AIRLINE", label: t.ownerCategory.airline },
		{ value: "LESSOR", label: t.ownerCategory.lessor },
		{ value: "TRUSTEE", label: t.ownerCategory.trustee },
		{ value: "FINANCE", label: t.ownerCategory.finance },
		{ value: "MRO", label: t.ownerCategory.mro },
		{ value: "PRIVATE", label: t.ownerCategory.private },
	];

	return (
		<div className="filters">
			<Select
				options={statusOptions}
				placeholder={t.filters.allStatus}
				value={statusFilter}
				onChange={(e) => onStatusChange(e.target.value)}
				aria-label={t.filters.allStatus}
			/>

			<Select
				options={ownerOptions}
				placeholder={t.filters.allOwners}
				value={ownerFilter}
				onChange={(e) => onOwnerChange(e.target.value)}
				aria-label={t.filters.allOwners}
			/>

			<Input
				type="number"
				placeholder={t.filters.minAge}
				value={minAge}
				onChange={(e) => onMinAgeChange(e.target.value)}
				style={{ width: 80 }}
				aria-label={t.filters.minAge}
			/>

			<Input
				type="number"
				placeholder={t.filters.minParkedDays}
				value={minParkedDays}
				onChange={(e) => onMinParkedDaysChange(e.target.value)}
				style={{ width: 120 }}
				aria-label={t.filters.minParkedDays}
			/>

			<label className="filter-checkbox">
				<input
					type="checkbox"
					checked={hotOnly}
					onChange={(e) => onHotOnlyChange(e.target.checked)}
				/>
				🔥 {t.filters.hotOnly}
			</label>

			<Button onClick={onApply}>{t.filters.apply}</Button>
			<Button onClick={onDealPreset} className="btn-deal-preset">
				{t.filters.dealPreset}
			</Button>
			<Button onClick={onReset} className="btn-reset">
				{t.filters.reset}
			</Button>

			<span className="result-count">
				{interpolate(t.filters.results, { count: resultCount })}
			</span>
		</div>
	);
}

