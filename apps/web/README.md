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

## Layout

| Directory             | Holds                                                       |
| --------------------- | ----------------------------------------------------------- |
| `src/api/`            | The API client                                              |
| `src/prediction/`     | Requests, flights, links and exports, without any page code |
| `src/calc/`           | The burst calculator                                        |
| `src/map/`, `src/ui/` | The map and the panels                                      |
| `src/sites/`          | Preset and saved launch sites                               |

See the [class](docs/diagrams/classes.puml) and
[request](docs/diagrams/prediction.puml) diagrams.

## Links

A prediction can be shared by copying the page's address. The parameters are
those of the original predictor, so its links work here too.

## Credits

Rewritten from the
[SondeHub Leaflet predictor](https://github.com/projecthorus/leaflet_predictor)
by Mark Jessop, itself based on the Cambridge University Spaceflight predictor by
Jon Sowman, Adam Greig, Daniel Richman and others. Licensed under the
[GNU GPL 3](../../LICENSE).
