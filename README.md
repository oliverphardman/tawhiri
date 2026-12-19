# Tawhiri

High altitude balloon flight path prediction.

> [!IMPORTANT]
> After cloning, run this once to enable the Git hooks:
>
> ```sh
> git config core.hooksPath .githooks
> ```

## Apps

| Path                 | What it is                                     |
| -------------------- | ---------------------------------------------- |
| [apps/api](apps/api) | The prediction API and the forecast downloader |
| [apps/web](apps/web) | The map that uses the API                      |

Predictions can be made at <https://tawhiri.oliverhardman.dev>, and the API is
served at <https://api.tawhiri.oliverhardman.dev/api/v2/docs>.

## Layout

- `apps/`: one directory per app, each with its own code, tests and docs
- `infra/`: the Terraform that [hosts both on AWS](infra/README.md)
- `docs/`: diagrams that span apps
- `compose.yaml`: runs the API and downloader together

To run the API and downloader with Docker:

```sh
docker compose up -d
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and
[SECURITY.md](SECURITY.md) to report a vulnerability.

## History and licence

Tawhiri was written by Cambridge University Spaceflight and extended by Project
Horus and SondeHub; see [AUTHORS](AUTHORS). This repository is a fork, licensed
under the [GNU GPL 3](LICENSE).

Version 1 ends at commit `03170ee`.
