import { beforeEach, describe, expect, it } from "vitest";
import { byId } from "../src/ui/dom.ts";
import { LaunchForm } from "../src/ui/launchForm.ts";
import { PlanForm } from "../src/ui/planForm.ts";
import { RuleBuilder } from "../src/ui/ruleBuilder.ts";
import { TimeZone } from "../src/time/timeZone.ts";
import { NOW } from "./fixtures.ts";
import { input, loadPage, type, utc } from "./page.ts";

beforeEach(loadPage);

function setUp(zone = utc) {
	const form = new LaunchForm(zone);
	form.setPosition(52.2, 0.1, 120);
	const rules = new RuleBuilder({ edit: () => () => {} });
	return { form, rules, plan: new PlanForm(form, rules, zone, NOW) };
}

describe("PlanForm", () => {
	it("starts with a window of the next few days, so that no launch time has passed", () => {
		setUp();

		expect(input("plan-start-date").value).toBe("2026-05-02");
		expect(input("plan-end-date").value).toBe("2026-05-04");
		expect(input("plan-start-time").value).toBe("09:00");
		expect(input("plan-end-time").value).toBe("17:00");
	});

	it("takes the dates from the chosen time zone", () => {
		setUp(new TimeZone(() => "Pacific/Kiritimati"));

		expect(input("plan-start-date").value).toBe("2026-05-03");
		expect(input("plan-end-date").value).toBe("2026-05-05");
	});

	it("reads the launch position and the flight from the shared form", () => {
		const { plan } = setUp();

		expect(plan.read()).toMatchObject({
			latitude: 52.2,
			longitude: 0.1,
			altitude: 120,
			profile: "standard",
			providers: [],
			pointSeconds: 60,
			ascentRate: { min: "5", max: "" },
			targetAltitude: { min: "30000", max: "" },
			descentRate: { min: "5", max: "" },
		});
	});

	it("reads ranges as typed", () => {
		const { plan } = setUp();
		type("plan-ascent-min", "4");
		type("plan-ascent-max", "7");

		expect(plan.read().ascentRate).toEqual({ min: "4", max: "7" });
	});

	it("reads the window and the days chosen", () => {
		const { plan } = setUp();
		type("plan-start-time", "10:00");
		type("plan-end-time", "16:00");
		type("plan-interval", "180", "change");
		for (const day of ["mon", "wed", "thu"]) {
			const box = byId("plan-weekdays").querySelector<HTMLInputElement>(
				`[value="${day}"]`,
			) as HTMLInputElement;
			box.checked = true;
			box.dispatchEvent(new Event("change", { bubbles: true }));
		}

		expect(plan.read().window).toEqual({
			startDate: "2026-05-02",
			endDate: "2026-05-04",
			startTime: "10:00",
			endTime: "16:00",
			weekdays: ["mon", "wed", "thu"],
			intervalMinutes: "180",
		});
	});

	it("shows the fields each profile needs", () => {
		setUp();
		const rows = () =>
			[...byId("plan-ranges").querySelectorAll<HTMLElement>(".range-row")].map(
				(row) => [row.querySelector(".range-label")?.textContent, row.hidden],
			);

		expect(rows()).toEqual([
			["Ascent (m/s)", false],
			["Burst (m)", false],
			["Descent (m/s)", false],
			["Float for (hours)", true],
		]);

		type("profile", "float", "change");
		expect(rows()).toEqual([
			["Ascent (m/s)", false],
			["Float (m)", false],
			["Descent (m/s)", true],
			["Float for (hours)", false],
		]);
	});

	it("names the time zone the window is in", () => {
		const { plan } = setUp(new TimeZone(() => "Europe/London"));
		expect(
			byId("plan-window").querySelector(".zone-name")?.textContent,
		).toMatch(/^(GMT|BST|UTC)/);
		plan.showZone();
	});

	it("includes the rules", () => {
		const { plan } = setUp();
		byId("add-rule").click();

		expect(plan.read().rules).toHaveLength(1);
	});
});
