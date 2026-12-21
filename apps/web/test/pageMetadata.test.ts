import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import page from "../index.html?raw";

const meta = (selector: string) =>
	document.head.querySelector(selector)?.getAttribute("content");

const publicFile = (url: string) =>
	join(import.meta.dirname, "../public", new URL(url, "https://x").pathname);

const pathOf = (url: string) => new URL(url, "https://x").pathname;

function localReferences(): string[] {
	const references = [
		...document.head.querySelectorAll(
			"link[rel~='icon'], link[rel='apple-touch-icon'], link[rel='manifest']",
		),
	].map((link) => link.getAttribute("href") ?? "");
	return references.filter((href) => href.startsWith("/"));
}

describe("page metadata", () => {
	beforeEach(() => {
		document.documentElement.innerHTML = page;
	});

	it("describes the page for search and for sharing", () => {
		expect(document.title).toBe("Tawhiri Predictor");
		expect(meta("meta[name=description]")).toBeTruthy();
		expect(meta("meta[property='og:title']")).toBe(document.title);
		expect(meta("meta[property='og:type']")).toBe("website");
		expect(meta("meta[property='og:description']")).toBe(
			meta("meta[name=description]"),
		);
		expect(meta("meta[name='twitter:card']")).toBe("summary_large_image");
	});

	it("gives the same absolute URLs to the link and the share cards", () => {
		const canonical = document.head
			.querySelector("link[rel=canonical]")
			?.getAttribute("href");
		expect(canonical).toBe("%SITE_URL%/");
		expect(meta("meta[property='og:url']")).toBe(canonical);
		expect(meta("meta[property='og:image']")).toBe(
			meta("meta[name='twitter:image']"),
		);
	});

	it("has structured data that parses as a web application", () => {
		const script = document.head.querySelector(
			"script[type='application/ld+json']",
		);
		const data = JSON.parse(script?.textContent ?? "");
		expect(data).toMatchObject({
			"@context": "https://schema.org",
			"@type": "WebApplication",
			name: "Tawhiri Predictor",
			url: "%SITE_URL%/",
		});
	});

	it("only refers to files that exist", () => {
		const images = [
			meta("meta[property='og:image']") ?? "",
			...localReferences(),
		].map((url) => url.replace("%SITE_URL%", ""));
		expect(images.length).toBeGreaterThan(3);
		for (const url of images) {
			expect(existsSync(publicFile(url)), url).toBe(true);
		}
	});

	const manifest = () =>
		JSON.parse(readFileSync(publicFile("/site.webmanifest"), "utf8")) as {
			id: string;
			start_url: string;
			icons: { src: string; sizes: string; purpose?: string }[];
			screenshots: { src: string; sizes: string }[];
			shortcuts: { url: string }[];
		};

	const pngSize = (url: string) => {
		const png = readFileSync(publicFile(pathOf(url)));
		return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
	};

	it("has a manifest that identifies the app", () => {
		expect(manifest()).toMatchObject({ id: "/", start_url: "/" });
	});

	it("has manifest images of the sizes it states", () => {
		const { icons, screenshots } = manifest();
		for (const { src, sizes } of [...icons, ...screenshots]) {
			expect(existsSync(publicFile(pathOf(src))), src).toBe(true);
			if (src.endsWith(".png")) {
				expect(pngSize(src), src).toBe(sizes);
			}
		}
	});

	it("keeps the maskable icon separate", () => {
		const maskable = manifest().icons.filter((icon) =>
			icon.purpose?.includes("maskable"),
		);
		expect(maskable.map((icon) => icon.purpose)).toEqual(["maskable"]);
	});

	it("has shortcuts the app knows", () => {
		expect(manifest().shortcuts.map((shortcut) => shortcut.url)).toEqual([
			"/?open=finder",
			"/?open=flights",
		]);
	});
});
