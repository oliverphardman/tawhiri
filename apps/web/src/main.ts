import { TawhiriClient } from "./api/tawhiriClient.ts";
import { PredictionMap } from "./map/predictionMap.ts";
import { PredictorApp } from "./predictorApp.ts";
import { fromPermalink } from "./prediction/permalink.ts";
import presets from "./sites/presets.json";
import { SiteRepository } from "./sites/siteRepository.ts";
import "./styles.css";
import { BurstDialog } from "./ui/burstDialog.ts";
import { byId } from "./ui/dom.ts";
import { LaunchForm } from "./ui/launchForm.ts";
import { ResultsPanel } from "./ui/resultsPanel.ts";
import { SitesDialog } from "./ui/sitesDialog.ts";

const client = new TawhiriClient(
	import.meta.env.VITE_API_URL ?? "/api/v2",
	window.fetch.bind(window),
);
const form = new LaunchForm();
const map = new PredictionMap(byId("map"), byId("panel"));
const app = new PredictorApp(
	client,
	form,
	new ResultsPanel(),
	map,
	window.history,
);
const sites = new SiteRepository(window.localStorage);
const listSites = () => form.setSites([...presets, ...sites.list()]);

const [home] = presets;
if (home) {
	form.setPosition(home.latitude, home.longitude, null);
}
const link = new URLSearchParams(window.location.search);
form.apply(fromPermalink(link));
listSites();

new SitesDialog(sites, () => form.read(), listSites);
new BurstDialog((ascentRate, burstAltitude) =>
	form.setFlight(ascentRate, burstAltitude),
);
byId("pick-position").addEventListener("click", () => {
	void app.pickLaunchSite();
});
byId("about-button").addEventListener("click", () => {
	byId<HTMLDialogElement>("about-dialog").showModal();
});
byId("toggle-panel").addEventListener("click", (event) => {
	const collapsed = byId("panel").classList.toggle("collapsed");
	(event.currentTarget as HTMLButtonElement).textContent = collapsed
		? "Show"
		: "Hide";
});
const cursor = byId("cursor");
map.onPointerMove((position) => {
	cursor.textContent = app.describeCursor(position);
});

app.start();
// A shared link to a launch runs it straight away.
if (link.has("launch_datetime")) {
	void app.predict();
}
