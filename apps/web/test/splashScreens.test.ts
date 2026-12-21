// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { HtmlTagDescriptor } from "vite";
import { SCREENS, splashScreens } from "../splashScreens.ts";

type Emitted = { fileName: string; source: Buffer };

function tags(): HtmlTagDescriptor[] {
	const transform = splashScreens()
		.transformIndexHtml as () => HtmlTagDescriptor[];
	return transform();
}

function generate() {
	const emitFile = vi.fn<(file: Emitted) => void>();
	const generateBundle = splashScreens().generateBundle as unknown as (this: {
		emitFile: typeof emitFile;
	}) => void;
	generateBundle.call({ emitFile });
	return emitFile.mock.calls.map(([file]) => file);
}

const links = () => tags().filter((tag) => tag.tag === "link");

const pngSize = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];

describe("splash screens", () => {
	it("lets iOS show them for the installed app", () => {
		expect(tags()).toContainEqual(
			expect.objectContaining({
				attrs: { name: "apple-mobile-web-app-capable", content: "yes" },
			}),
		);
	});

	it("targets each screen with its own media query and image", () => {
		for (const attribute of ["media", "href"]) {
			const values = links().map((tag) => tag.attrs?.[attribute]);
			expect(new Set(values).size).toBe(SCREENS.length);
		}
	});

	it("draws every linked image at the size of its screen", () => {
		const images = new Map(
			generate().map((file) => [`/${file.fileName}`, file.source]),
		);
		expect(images.size).toBe(SCREENS.length);
		const targets = links();
		SCREENS.forEach(({ width, height, ratio, orientation }, index) => {
			const portrait = [width * ratio, height * ratio];
			const image = images.get(String(targets[index]?.attrs?.href));
			expect(image && pngSize(image)).toEqual(
				orientation === "portrait" ? portrait : portrait.reverse(),
			);
		});
	}, 30_000);
});
