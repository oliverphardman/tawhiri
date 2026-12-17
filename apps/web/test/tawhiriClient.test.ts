import { describe, expect, it, vi } from "vitest";
import { TawhiriClient } from "../src/api/tawhiriClient.ts";

function client(response: Response | Error) {
	const fetcher = vi.fn<typeof fetch>(async () => {
		if (response instanceof Error) {
			throw response;
		}
		return response;
	});
	return { api: new TawhiriClient("/api/v2", fetcher), fetcher };
}

const query = new URLSearchParams({ ascent_rate: "5" });

describe("TawhiriClient", () => {
	it("requests predictions", async () => {
		const { api, fetcher } = client(Response.json({ output: {} }));
		await expect(api.predict(query)).resolves.toEqual({ output: {} });
		expect(fetcher).toHaveBeenCalledWith("/api/v2/predictions?ascent_rate=5");
	});

	it("searches plans by posting them", async () => {
		const { api, fetcher } = client(Response.json({ output: { flights: [] } }));
		const plan = { profile: "standard", ascent_rate: 5 } as never;

		await expect(api.searchPlans(plan)).resolves.toEqual({
			output: { flights: [] },
		});

		const body = JSON.stringify(plan);
		const hash = await crypto.subtle.digest(
			"SHA-256",
			new TextEncoder().encode(body),
		);
		expect(fetcher).toHaveBeenCalledWith("/api/v2/plans/search", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"x-amz-content-sha256": Buffer.from(hash).toString("hex"),
			},
			body,
		});
	});

	it("explains why a plan was refused", async () => {
		const { api } = client(
			Response.json(
				{
					detail: "One or more parameters are invalid.",
					errors: [
						{ parameter: "rules.0.then.0", message: "Value error, bad." },
					],
				},
				{ status: 400 },
			),
		);

		await expect(api.searchPlans({} as never)).rejects.toThrow(
			"rules.0.then.0: Value error, bad.",
		);
	});

	it("lists the latest datasets", async () => {
		const { api } = client(Response.json({ datasets: [] }));
		await expect(api.latestDatasets()).resolves.toEqual([]);
	});

	it.each([
		[
			Response.json(
				{
					detail: "Invalid.",
					errors: [{ parameter: "ascent_rate", message: "Too low." }],
				},
				{ status: 400 },
			),
			"Invalid. ascent_rate: Too low.",
		],
		[new Response("<html>", { status: 502 }), "ran into a problem"],
		[new Response("<html>", { status: 400 }), "HTTP 400"],
		[new Response("", { status: 403 }), "Too many requests"],
		[new TypeError("offline"), "could not be reached"],
	])("explains a failure", async (response, message) => {
		await expect(client(response).api.predict(query)).rejects.toThrow(message);
	});
});
