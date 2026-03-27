import type { ButtonHTMLAttributes } from "react";
import type { ButtonSize, ButtonVariant } from "../types/ui";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
	variant?: ButtonVariant;
	size?: ButtonSize;
}

export function Button({
	variant = "primary",
	size = "md",
	className = "",
	children,
	...rest
}: Props) {
	const classes = ["btn", `btn--${variant}`, `btn--${size}`, className].filter(Boolean).join(" ");

	return (
		<button type="button" className={classes} {...rest}>
			{children}
		</button>
	);
}
