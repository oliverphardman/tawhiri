# Tawhiri web client

A map for predicting balloon flights with the [Tawhiri API](../api), live at
<https://tawhiri.oliverhardman.dev>.

## Development

Needs Node 24 or later and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm run dev
```

`/api` is proxied to an API on <http://localhost:8000>. To use the hosted one
instead:

```sh
VITE_API_URL=https://tawhiri.oliverhardman.dev/api/v2 pnpm run dev
```

`VITE_API_URL` is fixed when the site is built, and defaults to `/api/v2`.
`VITE_SITE_URL`, which the canonical link, share cards, structured data, `robots.txt`
and `sitemap.xml` use, is fixed the same way and defaults to the live site. The share
image is drawn from `design/og-image.svg`. The splash scene is drawn by
`src/splash/splashScene.ts`: each build renders it, without the balloon, as the iOS
launch images, and the installed app then draws it again to fly the balloon in. Add new
screen sizes in `splashScreens.ts`. `public/icon-maskable-512.png` is drawn from
`design/icon-maskable.svg`, and the manifest's screenshots are captures of the app.

```sh
pnpm run lint
pnpm run format
pnpm test
pnpm run build
```

## Features

- Single launches or up to a week of repeated launches, from any mix of forecast
  providers, with the credit each provider's licence requires shown beside the
  data.
- Predictions fetched in the background while values are changed, so that they
  show sooner. `PREFETCH_PREDICTIONS` in `src/prediction/prefetcher.ts` turns
  this off.
- Predictions ask for the latest dataset versions by name, so that the API's
  cache can serve them again. A launch "now" is the start of the next minute.
- Providers averaged into one path, or predicted individually with a colour for
  each.
- Times in the device's time zone, or any other chosen under Advanced options.
  Links and downloads stay in UTC.
- Coordinates pasted as "latitude, longitude", including from a map's address,
  fill both boxes.
- A timeline: drag the journey between launch times, scrub or play a flight
  forwards and backwards at 0.5x to 8x (1x is five minutes of flight a second).
- Launch sites and flights saved in the browser. A saved flight re-uses its saved
  prediction until a selected provider publishes a newer forecast.
- JSON, CSV and KML exports of the flight that is selected, made in the browser.
- A flight plan finder under the Advanced tab: parameters may be given as ranges,
  with a launch window and up to 10 if/then rules about where and when the flight
  must be. The API searches for flights that satisfy them (see its
  `flight_plans` page). Conditions are joined with and or or, and are tested at each point of the flight: Stage is a condition like any other, and a then condition may ask to hold at some point rather than every point. Polygons for rules are
  drawn and dragged on the map, and a position in a rule, or the launch position,
  can be picked by clicking the map. The panel opens wider in the finder.
  Dates and times of the window are in the chosen time zone; times in rules are UTC.
  The search runs in the background and is polled for. A plan's link (`?plan=`, and
  `&flight=` for the selected flight) fills in the form again and shows its flights
  while the forecast it used is current. Plans can be saved in the browser, and
  exported to or imported from a JSON file. Dates that have passed are highlighted
  before anything is sent.
- Every flight of a prediction listed in a panel from the right edge, where one
  is chosen to show on the map and the timeline. Every flight has an identifier, which
  is put in the URL (`?flight=`) when the flight is selected and opens it by itself.

Emptying the date or time goes back to launching now.

Everything the user saves stays in `localStorage`.

## Layout

| Directory                          | Holds                                                         |
| ---------------------------------- | ------------------------------------------------------------- |
| `src/api/`                         | The API client                                                |
| `src/prediction/`                  | Requests, flights, links and exports, without any page code   |
| `src/playback/`, `src/player/`     | The playback clock, and what joins it to the map and timeline |
| `src/flights/`, `src/sites/`       | Saved flights, and preset and saved launch sites              |
| `src/preferences/`, `src/storage/` | Interface choices, and keeping lists in the browser           |
| `src/calc/`                        | The burst calculator                                          |
| `src/time/`                        | Showing and reading times in the chosen time zone             |
| `src/map/`, `src/ui/`              | The map, the panels and the timeline                          |

See the [class](docs/diagrams/classes.puml),
[request](docs/diagrams/prediction.puml),
[saved flight](docs/diagrams/saved-flight.puml) and
[playback](docs/diagrams/playback.puml) diagrams.

## Links

A prediction can be shared with the Share URL button, or by copying the page's
address. Both record the launch time that was predicted; a link opened after that
time has passed launches now, and says so. The parameters are those of the
original predictor, so its links work here too.

## Credits

Rewritten from the
[SondeHub Leaflet predictor](https://github.com/projecthorus/leaflet_predictor)
by Mark Jessop, itself based on the Cambridge University Spaceflight predictor by
Jon Sowman, Adam Greig, Daniel Richman and others. Licensed under the
[GNU GPL 3](../../LICENSE). Set in [Inter](https://rsms.me/inter/), under the
SIL Open Font License.
