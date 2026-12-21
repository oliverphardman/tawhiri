import { loadEnv, type Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { version } from "./package.json" with { type: "json" };
import { siteMetadata } from "./siteMetadata.ts";
import { splashScreens } from "./splashScreens.ts";

const DEFAULT_SITE_URL = "https://tawhiri.oliverhardman.dev";

const appVersion: Plugin = {
	name: "app-version",
	transformIndexHtml: (html) => html.replaceAll("%APP_VERSION%", version),
};

export default defineConfig(({ mode }) => {
	const { VITE_SITE_URL } = loadEnv(mode, import.meta.dirname, "VITE_");
	return {
		plugins: [
			siteMetadata(VITE_SITE_URL || DEFAULT_SITE_URL),
			appVersion,
			splashScreens(),
		],
		test: { environment: "jsdom" },
		build: {
			// Keeps images as files, which the content security policy allows.
			assetsInlineLimit: 0,
		},
		server: {
			fs: { allow: [".", "../api/tawhiri/assistant"] },
			proxy: { "/api": "http://localhost:8000" },
		},
	};
});
