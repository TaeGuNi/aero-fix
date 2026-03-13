"use client";

import {
	createContext,
	useContext,
	useState,
	useEffect,
	useCallback,
	type ReactNode,
} from "react";

import en from "./en.json";
import ko from "./ko.json";
import de from "./de.json";
import fr from "./fr.json";

// ─── Types ───────────────────────────────────────────

export type Locale = "en" | "ko" | "de" | "fr";
export type TranslationMap = typeof en;

const LOCALE_MAP: Record<Locale, TranslationMap> = { en, ko, de, fr };
const SUPPORTED_LOCALES: readonly Locale[] = ["en", "ko", "de", "fr"] as const;
const DEFAULT_LOCALE: Locale = "en";
const STORAGE_KEY = "aerofix-locale";

// ─── Context ─────────────────────────────────────────

interface LocaleContextValue {
	locale: Locale;
	t: TranslationMap;
	setLocale: (locale: Locale) => void;
	supportedLocales: readonly Locale[];
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

// ─── Provider ────────────────────────────────────────

export function LocaleProvider({ children }: { children: ReactNode }) {
	// SSR과 CSR 초기 렌더 동일하게 DEFAULT_LOCALE 사용 → Hydration mismatch 방지
	const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);

	// 클라이언트 마운트 후 저장된/브라우저 로케일 복원
	useEffect(() => {
		const saved = localStorage.getItem(STORAGE_KEY);
		if (saved && isValidLocale(saved)) {
			setLocaleState(saved);
			return;
		}
		const detected = detectBrowserLocale();
		if (detected !== DEFAULT_LOCALE) setLocaleState(detected);
	}, []);

	const setLocale = useCallback((next: Locale) => {
		setLocaleState(next);
		if (typeof window !== "undefined") {
			localStorage.setItem(STORAGE_KEY, next);
			document.documentElement.lang = next;
		}
	}, []);

	const value: LocaleContextValue = {
		locale,
		t: LOCALE_MAP[locale],
		setLocale,
		supportedLocales: SUPPORTED_LOCALES,
	};

	return (
		<LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
	);
}

// ─── Hook ────────────────────────────────────────────

export function useLocale(): LocaleContextValue {
	const ctx = useContext(LocaleContext);
	if (!ctx) {
		throw new Error("useLocale must be used within <LocaleProvider>");
	}
	return ctx;
}

// ─── Utilities ───────────────────────────────────────

function isValidLocale(value: string): value is Locale {
	return SUPPORTED_LOCALES.includes(value as Locale);
}

function detectBrowserLocale(): Locale {
	if (typeof navigator === "undefined") return DEFAULT_LOCALE;
	const browserLang = navigator.language.split("-")[0].toLowerCase();
	return isValidLocale(browserLang) ? browserLang : DEFAULT_LOCALE;
}

/**
 * 번역 문자열 내 {key} 플레이스홀더를 치환한다.
 * 예: interpolate("{count} results", { count: 42 }) → "42 results"
 */
export function interpolate(
	template: string,
	params: Record<string, string | number>,
): string {
	let result = template;
	for (const [key, val] of Object.entries(params)) {
		result = result.replace(`{${key}}`, String(val));
	}
	return result;
}
