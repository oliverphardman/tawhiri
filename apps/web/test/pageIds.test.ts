import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import page from "../index.html?raw";

const SOURCE = join(import.meta.dirname, "..", "src");
const LOOKUP = /byId(?:<[^>(]*>)?\(\s*["']([\w-]+)["']\s*\)/g;

function sources(directory: string): string[] {
	return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
		entry.isDirectory()
			? sources(join(directory, entry.name))
			: entry.name.endsWith(".ts")
				? [join(directory, entry.name)]
				: [],
	);
}

describe("the page", () => {
	it("has every element the code looks up by id", () => {
		const ids = new Set(
			[...page.matchAll(/\sid="([\w-]+)"/g)].map((match) => match[1]),
		);
		const missing = sources(SOURCE).flatMap((file) =>
			[...readFileSync(file, "utf8").matchAll(LOOKUP)]
				.map((match) => match[1] as string)
				.filter((id) => !ids.has(id))
				.map((id) => `${id} (${file.slice(SOURCE.length + 1)})`),
		);

		expect(missing).toEqual([]);
	});

	it("has no id twice", () => {
		const ids = [...page.matchAll(/\sid="([\w-]+)"/g)].map((match) => match[1]);

		expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
	});
});
