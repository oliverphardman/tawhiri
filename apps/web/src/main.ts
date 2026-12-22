import { PinningClient } from "./api/pinningClient.ts";
import { TawhiriClient } from "./api/tawhiriClient.ts";
import { FlightRepository } from "./flights/flightRepository.ts";
import { isIdentifier } from "./flights/identifier.ts";
import { SavedFlights } from "./flights/savedFlights.ts";
import { PredictionMap } from "./map/predictionMap.ts";
import type { FrameScheduler } from "./playback/playback.ts";
import { PlanApp } from "./plans/planApp.ts";
import { SavedPlans } from "./plans/savedPlans.ts";
import { overlays } from "./plans/overlays.ts";
import { FlightViewer } from "./player/flightViewer.ts";
import { limitDates } from "./ui/forecastRange.ts";
import { PredictorApp } from "./predictorApp.ts";
import { PreferenceStore } from "./preferences/preferences.ts";
import presets from "../../api/tawhiri/assistant/sites.json";
import { SiteRepository } from "./sites/siteRepository.ts";
import { SplashIntro } from "./splash/splashIntro.ts";
import "@fontsource-variable/inter";
import "./styles.css";
import { deviceTimeZone, TimeZone } from "./time/timeZone.ts";
import { AssistantPanel } from "./ui/assistantPanel.ts";
import { dismissOnBackdrop } from "./ui/dismissOnBackdrop.ts";
import { BurstDialog } from "./ui/burstDialog.ts";
import { byId } from "./ui/dom.ts";
import { FlightList } from "./ui/flightList.ts";
import { FlightsDialog } from "./ui/flightsDialog.ts";
import { LaunchForm } from "./ui/launchForm.ts";
import { runShortcut } from "./ui/launchShortcut.ts";
import { mapInsets } from "./ui/layout.ts";
import { ModeTabs } from "./ui/modeTabs.ts";
import { RunAvailability } from "./ui/runAvailability.ts";
import { bindOptionsDialog } from "./ui/optionsDialog.ts";
import { PlanForm } from "./ui/planForm.ts";
import { PanelSheet } from "./ui/panelSheet.ts";
import { PlansDialog } from "./ui/plansDialog.ts";
import { ResultsPanel } from "./ui/resultsPanel.ts";
import { PointPicker } from "./ui/pointPicker.ts";
import { RuleBuilder } from "./ui/ruleBuilder.ts";
import { SitesDialog } from "./ui/sitesDialog.ts";
import { Toaster } from "./ui/toaster.ts";

const uncovered = new SplashIntro(byId("splash"), window).play();

const scheduler: FrameScheduler = {
	request: (frame) => window.requestAnimationFrame(frame),
	cancel: (handle) => window.cancelAnimationFrame(handle),
};
const preferences = new PreferenceStore(
	window.localStorage,
	window.matchMedia("(prefers-reduced-motion: reduce)").matches,
	window.matchMedia("(pointer: coarse)").matches,
);
const zone = new TimeZone(
	() => preferences.get("timeZone") ?? deviceTimeZone(),
);

// The stylesheet keeps the map's controls clear of the timeline.
const dock = byId("dock");
new ResizeObserver(() => {
	document.documentElement.style.setProperty(
		"--dock-height",
		`${dock.offsetHeight}px`,
	);
}).observe(dock, { box: "border-box" });

const sheet = new PanelSheet(window.matchMedia("(width <= 700px)"));

const mapElement = byId("map");
const map = new PredictionMap(
	mapElement,
	() =>
		mapInsets(
			mapElement.getBoundingClientRect(),
			sheet.bounds,
			dock.getBoundingClientRect(),
			byId("flight-list").getBoundingClientRect(),
		),
	scheduler,
	zone,
);
const tawhiri = new TawhiriClient(
	import.meta.env.VITE_API_URL ?? "/api/v2",
	window.fetch.bind(window),
);
const client = new PinningClient(tawhiri);
const form = new LaunchForm(zone);
const saved = new SavedFlights(
	new FlightRepository(window.localStorage),
	client,
);
const results = new ResultsPanel(zone);
const toaster = new Toaster(byId("toasts"), preferences);
const viewer = new FlightViewer(map, preferences, scheduler, zone);
viewer.onWarnings((warnings) => {
	for (const warning of warnings) {
		toaster.warn(warning, { dismissable: true, ignoreMuting: true });
	}
});
const app = new PredictorApp(
	client,
	form,
	results,
	toaster,
	viewer,
	map,
	saved,
	{
		history: window.history,
		location: window.location,
		clipboard: window.navigator.clipboard,
	},
);

const tabs = new ModeTabs();
tabs.onChange((mode) => form.setMode(mode));
const picker = new PointPicker(map);
form.addPicker(picker, (position) => app.moveLaunchSite(position));
const rules = new RuleBuilder(map.regions, picker);
const planForm = new PlanForm(form, rules, zone);
limitDates(zone);
const plans = new PlanApp(
	tawhiri,
	form,
	planForm,
	results,
	toaster,
	viewer,
	zone,
	tabs,
	window.history,
);
const runAvailability = new RunAvailability(form, tabs, {
	simple: app,
	advanced: plans,
});
form.onInput(() => void runAvailability.refresh());
rules.onChange(() => void runAvailability.refresh());
tabs.onChange(() => void runAvailability.refresh());
document.addEventListener("visibilitychange", () => {
	if (document.visibilityState === "visible") {
		void runAvailability.refresh();
	}
});
new AssistantPanel(
	(prompt) => plans.draft(prompt),
	(patch) => {
		plans.apply(patch);
		void runAvailability.refresh();
	},
);
const flightList = new FlightList(zone, {
	select: (index) => viewer.select(index),
	clear: () => {
		viewer.clear();
		results.clear();
	},
});
viewer.onShow((set) => flightList.show(set));
viewer.onShow(() => sheet.collapse());
viewer.onShow(() => void runAvailability.refresh());
viewer.onClear(() => void runAvailability.refresh());
viewer.onSelect((index) => flightList.select(index));
viewer.onPick((index) => flightList.focus(index));
viewer.onClear(() => flightList.clear());

// Circles around the launch site follow it, and only the finder uses regions.
const showRegions = () => {
	const { latitude, longitude } = form.read();
	map.regions.show(
		tabs.mode === "advanced"
			? overlays(rules.read(), { latitude, longitude })
			: [],
	);
};
rules.onChange(showRegions);
tabs.onChange(showRegions);
form.onPositionChange(showRegions);

const sites = new SiteRepository(window.localStorage);
const listSites = () => form.setSites([...presets, ...sites.list()]);
const [home] = presets;
if (home) {
	form.setPosition(home.latitude, home.longitude, home.altitude);
}
listSites();

new SitesDialog(sites, {
	current: () => form.read(),
	use: ({ latitude, longitude, altitude }) => {
		form.setPosition(latitude, longitude, altitude);
		listSites();
		app.showLaunchSite();
	},
	changed: listSites,
});
new FlightsDialog(
	saved,
	{
		current: () => app.current,
		run: (flight) => void app.runSaved(flight),
	},
	zone,
);
new PlansDialog(new SavedPlans(window.localStorage), {
	current: () => plans.request(),
	use: (request, run) => void plans.load(request, run),
});
new BurstDialog((ascentRate, burstAltitude, descentRate) =>
	form.setFlight(ascentRate, burstAltitude, descentRate),
);
bindOptionsDialog(preferences, () => {
	form.showTime();
	planForm.showZone();
	limitDates(zone);
	viewer.refresh();
	flightList.refresh();
	results.showDatasets();
});
byId("share").addEventListener("click", () => {
	void app.share();
});
byId("open-forecasts").addEventListener("click", () => {
	byId<HTMLDialogElement>("about-dialog").showModal();
});

dismissOnBackdrop();
app.start();
plans.start();
const link = new URLSearchParams(window.location.search);
const planId = link.get("plan");
if (isIdentifier(planId)) {
	const flightId = link.get("flight");
	void plans.open(planId, isIdentifier(flightId) ? flightId : null);
} else {
	void app.openLink(link);
}
// After the splash, which an opened dialog would otherwise cover.
void uncovered.then(() =>
	runShortcut(link, {
		finder: () => tabs.set("advanced"),
		flights: () => byId("open-flights").click(),
	}),
);
