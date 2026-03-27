import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { LocaleProvider } from "./i18n/locale-provider";
import { DashboardPage } from "./pages/dashboard";
import "./styles/index.css";

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("Root element not found");

createRoot(rootEl).render(
	<StrictMode>
		<LocaleProvider>
			<DashboardPage />
		</LocaleProvider>
	</StrictMode>,
);
