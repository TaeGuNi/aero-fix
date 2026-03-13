"use client";

import type { Locale } from "../../i18n/locale-provider";

interface Props {
	locale: string;
	supportedLocales: readonly string[];
	onChangeLocale: (locale: Locale) => void;
}

const LOCALE_LABELS: Record<string, string> = {
	en: "EN",
	ko: "한",
	de: "DE",
	fr: "FR",
};

export function LocaleSwitcher({
	locale,
	supportedLocales,
	onChangeLocale,
}: Props) {
	return (
		<div className="locale-switcher" role="radiogroup" aria-label="Language">
			{supportedLocales.map((loc) => (
				<button
					key={loc}
					type="button"
					className={`locale-btn ${loc === locale ? "active" : ""}`}
					onClick={() => onChangeLocale(loc as Locale)}
					aria-checked={loc === locale}
					role="radio"
				>
					{LOCALE_LABELS[loc] ?? loc}
				</button>
			))}
		</div>
	);
}
