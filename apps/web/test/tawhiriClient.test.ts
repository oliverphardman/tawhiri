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

	it("creates plans by posting them", async () => {
		const { api, fetcher } = client(
			Response.json({ id: "plan", status: "pending" }, { status: 201 }),
		);
		const plan = { profile: "standard", ascent_rate: 5 } as never;

		await expect(api.createPlan(plan)).resolves.toEqual({
			id: "plan",
			status: "pending",
		});

		const body = JSON.stringify(plan);
		const hash = await crypto.subtle.digest(
			"SHA-256",
			new TextEncoder().encode(body),
		);
		expect(fetcher).toHaveBeenCalledWith("/api/v2/plans", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"x-amz-content-sha256": Buffer.from(hash).toString("hex"),
			},
			body,
		});
	});

	it("drafts plans by posting a description", async () => {
		const { api, fetcher } = client(Response.json({ profile: "standard" }));

		await expect(api.draftPlan("From Reading")).resolves.toEqual({
			profile: "standard",
		});

		const body = JSON.stringify({ prompt: "From Reading" });
		const hash = await crypto.subtle.digest(
			"SHA-256",
			new TextEncoder().encode(body),
		);
		expect(fetcher).toHaveBeenCalledWith("/api/v2/plan-drafts", {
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

		await expect(api.createPlan({} as never)).rejects.toThrow(
			"rules.0.then.0: Value error, bad.",
		);
	});

	it.each([
		["plan", "/api/v2/plans/an-id", (api: TawhiriClient) => api.plan("an-id")],
		[
			"flight set",
			"/api/v2/flight-sets/an-id",
			(api: TawhiriClient) => api.flightSet("an-id"),
		],
		[
			"flight",
			"/api/v2/flights/an-id",
			(api: TawhiriClient) => api.flight("an-id"),
		],
	])("gets a %s by its identifier", async (_name, url, get) => {
		const { api, fetcher } = client(Response.json({ id: "an-id" }));

		await expect(get(api)).resolves.toEqual({ id: "an-id" });

		expect(fetcher).toHaveBeenCalledWith(url);
	});

	it("does not let an identifier change the path", async () => {
		const { api, fetcher } = client(Response.json({}));

		await api.plan("../datasets/latest?x=1");

		expect(fetcher).toHaveBeenCalledWith(
			"/api/v2/plans/..%2Fdatasets%2Flatest%3Fx%3D1",
		);
	});

	it("reports a flight set that has expired", async () => {
		const { api } = client(
			Response.json(
				{ detail: "A newer forecast has replaced it." },
				{ status: 410 },
			),
		);

		await expect(api.flightSet("an-id")).rejects.toMatchObject({
			status: 410,
			message: "A newer forecast has replaced it.",
		});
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
