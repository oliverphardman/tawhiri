import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import { siteMetadata } from "./siteMetadata.ts";

const DEFAULT_SITE_URL = "https://tawhiri.oliverhardman.dev";

export default defineConfig(({ mode }) => {
	const { VITE_SITE_URL } = loadEnv(mode, import.meta.dirname, "VITE_");
	return {
		plugins: [siteMetadata(VITE_SITE_URL || DEFAULT_SITE_URL)],
		test: { environment: "jsdom" },
		build: {
			// Keeps images as files, which the content security policy allows.
			assetsInlineLimit: 0,
		},
		server: {
			proxy: { "/api": "http://localhost:8000" },
		},
	};
});
