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
VITE_API_URL=https://api.tawhiri.oliverhardman.dev/api/v2 pnpm run dev
```

`VITE_API_URL` is fixed when the site is built, and defaults to `/api/v2`.

```sh
pnpm run lint
pnpm run format
pnpm test
pnpm run build
```

## Features

- Single launches or a week of repeated launches, from any mix of forecast
  providers, with the credit each provider's licence requires shown beside the
  data.
- A timeline: drag the journey between launch times, scrub or play a flight
  forwards and backwards at 0.5x to 8x (1x is five minutes of flight a second).
- Launch sites and flights saved in the browser. A saved flight re-uses its saved
  prediction until a selected provider publishes a newer forecast.
- JSON, CSV and KML downloads, made in the browser.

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
[GNU GPL 3](../../LICENSE).
