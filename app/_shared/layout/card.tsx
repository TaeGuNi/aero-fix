"use client";

import type { CardVariant } from "../types/ui";
import { AnimatedCounter } from "../ui/animated-counter";

interface Props {
	value: string | number;
	label: string;
	variant?: CardVariant;
}

export function Card({ value, label, variant = "default" }: Props) {
	const isNumeric = typeof value === "number";

	return (
		<div className={`stat-card stat-card--${variant}`}>
			<div className="stat-value">
				{isNumeric ? <AnimatedCounter end={value} /> : value}
			</div>
			<div className="stat-label">{label}</div>
			<div className="stat-card__glow" />
		</div>
	);
}
