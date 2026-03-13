"use client";

import type { BadgeVariant } from "../types/ui";

interface Props {
	variant: BadgeVariant;
	children: React.ReactNode;
}

export function Badge({ variant, children }: Props) {
	return <span className={`badge ${variant}`}>{children}</span>;
}
