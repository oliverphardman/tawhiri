import { PinningClient } from "./api/pinningClient.ts";
import { TawhiriClient } from "./api/tawhiriClient.ts";
import { FlightRepository } from "./flights/flightRepository.ts";
import { SavedFlights } from "./flights/savedFlights.ts";
import { PredictionMap } from "./map/predictionMap.ts";
import type { FrameScheduler } from "./playback/playback.ts";
import { FlightViewer } from "./player/flightViewer.ts";
import { PredictorApp } from "./predictorApp.ts";
import { PreferenceStore } from "./preferences/preferences.ts";
import presets from "./sites/presets.json";
import { SiteRepository } from "./sites/siteRepository.ts";
import "@fontsource-variable/inter";
import "./styles.css";
import { deviceTimeZone, TimeZone } from "./time/timeZone.ts";
import { BurstDialog } from "./ui/burstDialog.ts";
import { byId } from "./ui/dom.ts";
import { FlightsDialog } from "./ui/flightsDialog.ts";
import { LaunchForm } from "./ui/launchForm.ts";
import { mapInsets } from "./ui/layout.ts";
import { bindOptionsDialog } from "./ui/optionsDialog.ts";
import { ResultsPanel } from "./ui/resultsPanel.ts";
import { SidePanel } from "./ui/sidePanel.ts";
import { SitesDialog } from "./ui/sitesDialog.ts";
import { Toaster } from "./ui/toaster.ts";

const scheduler: FrameScheduler = {
	request: (frame) => window.requestAnimationFrame(frame),
	cancel: (handle) => window.cancelAnimationFrame(handle),
};
const preferences = new PreferenceStore(
	window.localStorage,
	window.matchMedia("(prefers-reduced-motion: reduce)").matches,
);
new SidePanel(preferences);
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
}).observe(dock);

const mapElement = byId("map");
const map = new PredictionMap(
	mapElement,
	() =>
		mapInsets(
			mapElement.getBoundingClientRect(),
			byId("panel").getBoundingClientRect(),
			dock.getBoundingClientRect(),
		),
	scheduler,
	zone,
);
const client = new PinningClient(
	new TawhiriClient(
		import.meta.env.VITE_API_URL ?? "/api/v2",
		window.fetch.bind(window),
	),
);
const form = new LaunchForm(zone);
const saved = new SavedFlights(
	new FlightRepository(window.localStorage),
	client,
);
const results = new ResultsPanel(zone);
const toaster = new Toaster(byId("toasts"));
const viewer = new FlightViewer(map, preferences, scheduler, zone);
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
new BurstDialog((ascentRate, burstAltitude) =>
	form.setFlight(ascentRate, burstAltitude),
);
bindOptionsDialog(preferences, () => {
	form.showTime();
	viewer.refresh();
	results.showDatasets();
});
byId("share").addEventListener("click", () => {
	void app.share();
});
for (const [button, dialog] of [
	["open-forecasts", "forecasts-dialog"],
	["about-button", "about-dialog"],
] as const) {
	byId(button).addEventListener("click", () => {
		byId<HTMLDialogElement>(dialog).showModal();
	});
}

app.start();
void app.openLink(new URLSearchParams(window.location.search));
