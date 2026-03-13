"use client";

interface Props {
	width?: string;
	height?: string;
	borderRadius?: string;
	className?: string;
}

export function Skeleton({
	width = "100%",
	height = "1rem",
	borderRadius = "var(--radius-md)",
	className = "",
}: Props) {
	return (
		<div
			className={`skeleton ${className}`.trim()}
			style={{ width, height, borderRadius }}
			aria-hidden="true"
		/>
	);
}

export function SkeletonCard() {
	return (
		<div className="stat-card skeleton-card">
			<Skeleton height="2rem" width="60%" />
			<Skeleton height="0.8rem" width="80%" />
		</div>
	);
}

export function SkeletonTable({ rows = 5 }: { rows?: number }) {
	return (
		<div className="skeleton-table">
			{Array.from({ length: rows }, (_, i) => (
				<div key={i} className="skeleton-row" style={{ animationDelay: `${i * 80}ms` }}>
					<Skeleton width="15%" height="1rem" />
					<Skeleton width="20%" height="1rem" />
					<Skeleton width="25%" height="1rem" />
					<Skeleton width="10%" height="1rem" />
					<Skeleton width="30%" height="1rem" />
				</div>
			))}
		</div>
	);
}
