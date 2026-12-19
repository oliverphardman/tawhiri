# Infrastructure

Hosts the API at `https://api.tawhiri.oliverhardman.dev` and the web client at
`https://tawhiri.oliverhardman.dev`, in AWS account `965619007778`
(`eu-west-2`). See the [deployment diagram](../docs/deployment.puml).

| Directory    | Applied                 | Holds                                                                                        |
| ------------ | ----------------------- | -------------------------------------------------------------------------------------------- |
| `bootstrap/` | By hand, rarely         | State bucket, container registry, GitHub deploy role                                         |
| `stack/`     | By the Release workflow | DNS zone, data bucket, API function, downloader, site bucket, CloudFront and its access logs |
| `modules/`   |                         | The parts of `stack/`                                                                        |

The parent zone, `oliverhardman.dev`, is managed by the private `domains`
repository, which holds the `NS` and `DS` records delegating to this one.

## Releases

Merging the release-please pull request publishes a release. The Release workflow
then pushes the images to ECR and GHCR, applies `stack/` with that version, and
builds the web client and uploads it to its bucket. Its fingerprinted files are
cached for a year and the rest for five minutes. To
redeploy a release, run the workflow by hand with its tag.

It needs a GitHub environment named `Production`, limited to `main` and `v*`
tags, with the variable `AWS_ROLE` set to the `github_deploy_role_arn` output of
`bootstrap/`.

## Applying by hand

```sh
export AWS_PROFILE=tawhiri
terraform -chdir=stack init -backend-config=environments/prod.s3.tfbackend
terraform -chdir=stack apply -var-file=environments/prod.tfvars -var image_tag=<version>
```

## Setting up a new account

1. Create the state bucket, registry and role. The bucket cannot hold state before
   it exists, so the first apply keeps it locally and then moves it:

   ```sh
   cd bootstrap
   printf 'terraform {\n  backend "local" {}\n}\n' > backend_override.tf
   terraform init && terraform apply
   rm backend_override.tf
   terraform init -migrate-state -backend-config=prod.s3.tfbackend
   rm terraform.tfstate*
   ```

2. Push an `api` and an `ingest` image to the new registry.
3. Create the zone, then delegate it, as the certificate cannot be validated before:

   ```sh
   cd ../stack
   terraform init -backend-config=environments/prod.s3.tfbackend
   terraform apply -var-file=environments/prod.tfvars -var image_tag=<version> -target=module.dns
   terraform output name_servers ds_record
   ```

   Add both to `subdomain_delegations` in the `domains` repository and apply it.

4. Apply the whole stack, then run the downloader with the command in the
   `run_ingest_command` output, or wait for its hourly schedule. The first run
   fetches the elevation data and the forecasts, which takes a while; until then
   the API answers `503`.

## Operating

- Logs are in CloudWatch under `/tawhiri-prod/api` and `/tawhiri-prod/ingest`.
- CloudFront access logs, one JSON record per request, are in `us-east-1` under
  `/aws/vendedlogs/cloudfront/tawhiri-prod-api` and `…-web`. They include client
  IP addresses and are kept for 30 days.
- The API's CloudFront keeps predictions made from named dataset versions, and
  its other cacheable responses for an hour. The downloader invalidates the
  latest datasets when data changes, and each release clears the whole cache.
- There are no servers to log in to or patch.
- Changes to `bootstrap/`, such as new permissions for the deploy role, must be
  applied by hand before the release that needs them.
