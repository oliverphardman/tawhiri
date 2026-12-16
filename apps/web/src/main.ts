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
import { FloatingPanel, NARROW_SCREEN } from "./ui/floatingPanel.ts";
import { FlightsDialog } from "./ui/flightsDialog.ts";
import { LaunchForm } from "./ui/launchForm.ts";
import { mapInsets } from "./ui/layout.ts";
import { bindOptionsDialog } from "./ui/optionsDialog.ts";
import { ResultsPanel } from "./ui/resultsPanel.ts";
import { SitesDialog } from "./ui/sitesDialog.ts";

const scheduler: FrameScheduler = {
	request: (frame) => window.requestAnimationFrame(frame),
	cancel: (handle) => window.cancelAnimationFrame(handle),
};
const preferences = new PreferenceStore(
	window.localStorage,
	window.matchMedia("(prefers-reduced-motion: reduce)").matches,
);
new FloatingPanel(preferences, window.matchMedia(NARROW_SCREEN));
const zone = new TimeZone(
	() => preferences.get("timeZone") ?? deviceTimeZone(),
);

// The stylesheet moves the map's controls below the timeline on narrow screens.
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
const client = new TawhiriClient(
	import.meta.env.VITE_API_URL ?? "/api/v2",
	window.fetch.bind(window),
);
const form = new LaunchForm(zone);
const saved = new SavedFlights(
	new FlightRepository(window.localStorage),
	client,
);
const results = new ResultsPanel(zone);
const viewer = new FlightViewer(map, preferences, scheduler, zone);
const app = new PredictorApp(client, form, results, viewer, map, saved, {
	history: window.history,
	location: window.location,
	clipboard: window.navigator.clipboard,
});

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
const cursor = byId("cursor");
const showReadout = () => {
	cursor.hidden = !preferences.get("pointerReadout");
};
showReadout();
bindOptionsDialog(preferences, () => {
	showReadout();
	form.showTime();
	viewer.refresh();
	results.showDatasets();
});
map.onPointerMove((position) => {
	cursor.textContent = app.describeCursor(position);
});
byId("pick-position").addEventListener("click", () => {
	void app.pickLaunchSite();
});
byId("share").addEventListener("click", () => {
	void app.share();
});
byId("about-button").addEventListener("click", () => {
	byId<HTMLDialogElement>("about-dialog").showModal();
});

app.start();
void app.openLink(new URLSearchParams(window.location.search));
