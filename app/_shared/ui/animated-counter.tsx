"use client";

import { useEffect, useState, useRef } from "react";

interface Props {
	end: number;
	duration?: number;
	prefix?: string;
	suffix?: string;
}

/**
 * 숫자가 0부터 목표값까지 카운트업되는 애니메이션 컴포넌트.
 * easeOutExpo 이징으로 처음 빠르게 → 끝에서 천천히.
 */
export function AnimatedCounter({
	end,
	duration = 1200,
	prefix = "",
	suffix = "",
}: Props) {
	const [current, setCurrent] = useState(0);
	const prevEnd = useRef(0);

	useEffect(() => {
		if (end === prevEnd.current) return;
		prevEnd.current = end;

		const startTime = performance.now();
		const startVal = current;

		function tick(now: number) {
			const elapsed = now - startTime;
			const progress = Math.min(elapsed / duration, 1);
			const eased = 1 - Math.pow(1 - progress, 4);
			setCurrent(Math.round(startVal + (end - startVal) * eased));

			if (progress < 1) requestAnimationFrame(tick);
		}

		requestAnimationFrame(tick);
	}, [end, duration]);

	return (
		<>{prefix}{current.toLocaleString()}{suffix}</>
	);
}
