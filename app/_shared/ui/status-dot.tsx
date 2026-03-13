"use client";

interface Props {
	status: "online" | "warning" | "offline";
	label?: string;
}

export function StatusDot({ status, label }: Props) {
	return (
		<span className={`status-dot status-dot--${status}`}>
			<span className="status-dot__pulse" />
			{label && <span className="status-dot__label">{label}</span>}
		</span>
	);
}
