import { describe, expect, it, vi } from "vitest";
import { runShortcut } from "../src/ui/launchShortcut.ts";

const run = (link: string) => {
	const finder = vi.fn();
	runShortcut(new URLSearchParams(link), { finder });
	return finder;
};

describe("launch shortcut", () => {
	it("runs the shortcut named in the link", () => {
		expect(run("open=finder")).toHaveBeenCalledOnce();
	});

	it.each(["", "open=", "open=unknown", "open=toString"])(
		"ignores %j",
		(link) => {
			expect(run(link)).not.toHaveBeenCalled();
		},
	);
});
