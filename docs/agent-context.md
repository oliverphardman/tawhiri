# Context for agents

A briefing for anyone (human or agent) picking up this repository. It records how things fit together and why, and what is known to be unverified. Read `~/.claude/AGENTS.md` too: it sets the engineering and workflow rules.

## What this is

Tawhiri v2 predicts high altitude balloon flight paths and, on top of that, searches for launch times and flight parameters that satisfy user-written rules (the Flight Plan Finder).

| Path       | What                                                                                           |
| ---------- | ---------------------------------------------------------------------------------------------- |
| `apps/api` | Python 3.13, FastAPI, Cython solver. Predictor, plan search, storage, wind-data ingest         |
| `apps/web` | TypeScript, Vite, Leaflet. Map, plan form, rule builder, flight viewer                         |
| `infra`    | Terraform: `bootstrap` (applied by hand), `stack` (applied by the release workflow), `modules` |
| `docs`     | Cross-app docs. Per-app docs live in `apps/*/docs` (Sphinx `.rst`, PlantUML in `diagrams/`)    |

Prod: web `https://tawhiri.oliverhardman.dev`, API on the same host at `/api/v2` (docs at `/api/v2/docs`). AWS profile `tawhiri`, region `eu-west-2`. GitHub repo `oliverphardman/tawhiri-batch`.

## Workflow rules that matter

- Propose first and wait for agreement before substantial changes. Small obvious fixes may go ahead.
- Never push, open a PR or merge without the user's explicit say-so, even if other work was approved. Ask at each step.
- Conventional Commits with a scope (`feat(api): ...`). Squash-merge titles drive release-please: `fix:` is a patch bump, `feat:` a minor bump.
- No code comments or docstrings unless genuinely ambiguous; tell the user when adding one. Keep PlantUML diagrams and docs current with code. Write tests.
- Use pnpm. Python tools are in `apps/api/.venv` (`.venv/bin/python -m pytest`, `.venv/bin/ruff check .`, `.venv/bin/ruff format --check .`).
- After cloning: `git config core.hooksPath .githooks`.

## Checks before a PR

- API (`apps/api`): `.venv/bin/python -m pytest`, `ruff check .`, `ruff format --check .`.
- Web (`apps/web`): `pnpm lint` (eslint and tsc), `pnpm test`, `pnpm exec prettier --check .`, `pnpm build`.
- `docs/openapi.yaml` must match the app: `tests/test_openapi.py` compares it semantically with `scripts/export_openapi.py`. The committed file is not the raw export's formatting, so patch it by hand rather than overwriting it (otherwise the diff is about a thousand lines of noise).
- CI runs API, Web, Terraform and Trivy Scan. Trivy ignores are in `.github/.trivyignore.yml`.

## How a change reaches prod

1. Squash-merge a PR to `main`.
2. release-please opens "chore(main): release X.Y.Z". Merging that PR publishes a release.
3. The Release workflow builds images (ECR/GHCR), runs `terraform apply` on `infra/stack`, invalidates CloudFront, then builds the web app and uploads it to S3.
4. Smoke-test prod. A bare `curl -X POST` to the API gets 403 `InvalidSignatureException` from CloudFront OAC; add `-H "x-amz-content-sha256: $(printf %s "$BODY" | sha256sum | cut -d' ' -f1)"`.

Hosting: the API runs on Lambda (Lambda Web Adapter) behind the same CloudFront distribution as the site (`/api/*` behaviour) with OAC; wind tiles are in S3, filled by an hourly Fargate downloader. Plans, flight sets and flights are in DynamoDB (`tawhiri-prod-{plans,flight-sets,flights}`) with retention expiry; the plan worker is the Lambda invoking itself. Changes to the deploy role in `infra/bootstrap` must be applied by hand before the release that needs them. The parent DNS zone is in the private `oliverphardman/domains` repo, which deploys by Actions; check for running runs before a local `terraform` there. If local terraform reports an expired SSO token while the CLI works: `eval "$(aws configure export-credentials --profile tawhiri --format env)"`. CORS: `CORSMiddleware` in the app, plus a CloudFront origin request policy forwarding `Origin` and `Access-Control-Request-*`.

## Plans and rules

A plan request (`PlanRequest`, `apps/api/tawhiri/planning/plan.py`) gives launch point, ranges for ascent rate, burst altitude and so on, a launch window, and up to 10 rules. `PlanService` (`service.py`) tries launch times, searches the parameter ranges (`search.py`, `ParameterSpace`, `LaunchSearch`), predicts each flight, and tests rules in `FlightEvaluator`. Results are stored as a flight set; each flight has a permanent id. Flight sets can be exported and imported. Plans are asynchronous: `POST /plans` returns 201 and a pending plan; poll `GET /plans/{id}`.

### Rule semantics (since 2.14.0)

A rule is `{"if": [...], "then": [...]}` of conditions `{parameter, comparator, value, reference?, target?, quantifier?, join?}`.

- Rules are tested **at each sample point** of the flight. The IF list picks the points where it holds; an empty IF picks every point. A rule whose IF picks no point is not applied.
- Each THEN condition must hold at **every** picked point, at some point if it has `"quantifier": "any"`, or at the launch or landing point alone with `"launch"` or `"landing"`. An IF condition may not have a quantifier (rejected with a message).
- AND binds tighter than OR (`join: "or"`); the first condition of a list cannot be `or`. The shortfall of alternatives is that of the nearest group. `all` shortfall is the max over points; `any` is the min.
- **Stage** is an ordinary parameter (`ascent`, `float`, `descent`; named values accepted). `FlightTrack.stage_of`: before burst is ascent; after the last peak sample (or at burst when there is no float) is descent; otherwise float.
- The old `when` and `where` limits were removed. Plans stored by 2.12 and 2.13 that used `when` no longer validate and fail to open.
- Code: `planning/rules.py` (`Rule`), `conditions.py` (`Condition.at`, `evaluate`), `parameters.py` (registry), `comparators.py`, `track.py`, `regions.py`, `weekdays.py`. Diagram: `apps/api/docs/diagrams/plan_rules.puml`. User docs: `apps/api/docs/flight_plans.rst`.
- Parameters: altitude, latitude, longitude, speeds, course, distance and bearing (take a `reference`: launch, burst, landing or a point), proximity (takes a `target`), position (inside/outside a region, north/south/east/west of a point), stage, time_of_day, weekday, elapsed_time, flight_duration, peak_altitude, path_length.

### Proximity (since 2.15.0)

`proximity` is the distance in km to the nearest place of a `target`: `airport`, `busy_airport`, `oceans`, `water` (lakes, rivers and oceans), `military_base`, `tall_building` (over 150 m). `target` is required for proximity and rejected for other parameters. Zero when over a lake (and over the sea for `water`).

- Code: `planning/proximity.py`. `PointIndex` is an implicit k-d tree over unit vectors (about 45 microseconds a query, pure Python, no numpy at runtime). `Mask` is a bitmap for "inside water". `Feature` combines them. `SOURCES` maps each target to its data files and credit.
- Data: `apps/api/tawhiri/planning/data/*.bin` (about 6 MB, committed, shipped as package data). Rebuild with `apps/api/scripts/build_proximity_data.py [download dir]` (needs numpy, in the dev group). Downloads are cached in the directory given and reused.
- Sources: OurAirports (public domain; airports with scheduled service, "busy" is its large class, about 1,100); Natural Earth 10m (public domain; water sampled about every 5 km, so accurate to a few km); OpenStreetMap through Overpass (military bases; ODbL, credited in the plan's `attributions` when used); Wikidata SPARQL (CC0; about 1,150 tall buildings, not complete).
- Why Wikidata for tall buildings: the public Overpass servers were at capacity for that query. If Overpass is quiet, top up from OSM (`way["building"]["height"~...]`). Overpass needs a `User-Agent`; Wikidata needs height bands or it times out.
- A plan using a target adds its credit to `attributions` (`proximity.attributions`, called from `PlanService`).

## Web app

`apps/web/src/plans/` holds the draft model (`draft.ts`: `ConditionDraft`, `newCondition`), `catalogue.ts` (parameters, comparators, `TARGETS`), `planRequest.ts` (draft to API), `draftFromRequest.ts` (API to draft), `planApp.ts`. `src/ui/ruleBuilder.ts` renders rules: Parameter, Comparison, value, a "Measured from" reference for distance and bearing, a "To" target for proximity, and "How often it must hold" for THEN conditions. Choice parameters (stage) render a select. Keep the catalogue in step with the API's parameter and comparator registries. Diagram: `apps/web/docs/diagrams/classes.puml`. The panel and timeline dock animate together via `--panel-motion` in `styles.css`.

## Release history of this stretch

2.12.0 plans, flight sets, flight ids, DynamoDB, export/import; 2.12.1 and 2.12.2 CORS; 2.13.0 compass comparators, OR joins, map point picking, wider advanced panel, animation plays only when a result first appears; 2.14.0 per-point rules and Stage as a condition; 2.14.1 dock follows panel resize; 2.15.0 proximity.

## Known gaps

- The web UI changes since 2.13 were never viewed in a browser: dock animation, Stage select, "How often" select and the proximity "To" select. Tests and CI pass, but look at them.
- A proximity rule has been accepted by prod (201) but not watched to completion there.
- Proximity data limits are listed above; tall buildings and water accuracy are the weakest.
- Uncommitted work by someone else may be in the tree (for example `infra/stack/main.tf`); do not sweep it into unrelated commits.
