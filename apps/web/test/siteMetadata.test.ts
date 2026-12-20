import { describe, expect, it, vi } from "vitest";
import { siteMetadata } from "../siteMetadata.ts";

type Emitted = { fileName: string; source: string };

function build(siteUrl: string) {
	const plugin = siteMetadata(siteUrl);
	const emitFile = vi.fn<(file: Emitted) => void>();
	const transform = plugin.transformIndexHtml as (html: string) => string;
	const generateBundle = plugin.generateBundle as unknown as (this: {
		emitFile: typeof emitFile;
	}) => void;
	generateBundle.call({ emitFile });
	const emitted = (name: string) =>
		emitFile.mock.calls.find(([file]) => file.fileName === name)?.[0].source;
	return { transform, emitted };
}

describe("site metadata", () => {
	it("fills the site URL into every placeholder in the page", () => {
		const { transform } = build("https://example.com");
		expect(transform('<a href="%SITE_URL%/">%SITE_URL%/og.png</a>')).toBe(
			'<a href="https://example.com/">https://example.com/og.png</a>',
		);
	});

	it("uses the origin, ignoring any path or trailing slash", () => {
		const { transform } = build("https://example.com/some/path/");
		expect(transform("%SITE_URL%/")).toBe("https://example.com/");
	});

	it("points robots.txt at the sitemap", () => {
		const { emitted } = build("https://example.com");
		expect(emitted("robots.txt")).toContain(
			"Sitemap: https://example.com/sitemap.xml",
		);
	});

	it("links the API documentation and MCP server from llms.txt", () => {
		const { emitted } = build("https://example.com/some/path/");
		expect(emitted("llms.txt")).toMatch(/^# Tawhiri\n/);
		expect(emitted("llms.txt")).toContain("(https://example.com/api/v2/mcp)");
		expect(emitted("llms.txt")).toContain(
			"(https://example.com/api/v2/openapi.json)",
		);
	});

	it("credits the maintainer in humans.txt", () => {
		const { emitted } = build("https://example.com");
		expect(emitted("humans.txt")).toContain("Maintainer: Oliver Hardman");
	});

	it("lists the site in the sitemap", () => {
		const { emitted } = build("https://example.com");
		expect(emitted("sitemap.xml")).toContain("<loc>https://example.com/</loc>");
		expect(emitted("sitemap.xml")).toContain(
			"<loc>https://example.com/api/v2/docs</loc>",
		);
	});

	it.each(["", "tawhiri.example.com", "/relative"])(
		"rejects %j as the site URL",
		(siteUrl) => {
			expect(() => siteMetadata(siteUrl)).toThrow(/VITE_SITE_URL/);
		},
	);
});
