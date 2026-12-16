import { defineConfig } from "vitest/config";

export default defineConfig({
	test: { environment: "jsdom" },
	build: {
		// Keeps images as files, which the content security policy allows.
		assetsInlineLimit: 0,
	},
	server: {
		proxy: { "/api": "http://localhost:8000" },
	},
});
