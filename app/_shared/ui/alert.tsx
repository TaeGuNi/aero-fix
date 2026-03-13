"use client";

import type { AlertVariant } from "../types/ui";
import { Button } from "./button";

interface Props {
	variant?: AlertVariant;
	title?: string;
	message: string;
	actionLabel?: string;
	onAction?: () => void;
}

export function Alert({
	variant = "error",
	title,
	message,
	actionLabel,
	onAction,
}: Props) {
	return (
		<div role="alert" className={`alert alert--${variant}`}>
			{title && <strong>{title}: </strong>}
			{message}
			{actionLabel && onAction && (
				<Button
					variant="danger"
					size="sm"
					onClick={onAction}
					className="alert__action"
				>
					{actionLabel}
				</Button>
			)}
		</div>
	);
}
