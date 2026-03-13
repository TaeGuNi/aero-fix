"use client";

import type { SelectHTMLAttributes } from "react";

interface Props extends SelectHTMLAttributes<HTMLSelectElement> {
	options: { value: string; label: string }[];
	placeholder?: string;
}

export function Select({
	options,
	placeholder,
	className = "",
	...rest
}: Props) {
	return (
		<select className={`select ${className}`.trim()} {...rest}>
			{placeholder && <option value="">{placeholder}</option>}
			{options.map((opt) => (
				<option key={opt.value} value={opt.value}>
					{opt.label}
				</option>
			))}
		</select>
	);
}
