import type { Metadata } from "next";
import { LocaleProvider } from "./i18n/locale-provider";
import "./globals.css";

export const metadata: Metadata = {
	title: "AeroFix — Aviation Asset Intelligence",
	description:
		"Off-market deal discovery for aviation assets. Track parked aircraft, flight trends, and hot leads.",
};

export default function RootLayout({
	children,
}: { children: React.ReactNode }) {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<link
					rel="stylesheet"
					href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
					crossOrigin=""
				/>
			</head>
			<body>
				<LocaleProvider>{children}</LocaleProvider>
			</body>
		</html>
	);
}
