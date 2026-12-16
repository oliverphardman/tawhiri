# Infrastructure

Hosts the API at `https://api.tawhiri.oliverhardman.dev`, in AWS account
`965619007778` (`eu-west-2`). See the [deployment diagram](../docs/deployment.puml).

| Directory | Applied | Holds |
| --- | --- | --- |
| `bootstrap/` | By hand, rarely | State bucket, container registry, GitHub deploy role |
| `stack/` | By the Release workflow | DNS zone, network, ECS instance and services, CloudFront |
| `modules/` | | The parts of `stack/` |

The parent zone, `oliverhardman.dev`, is managed by the private `domains`
repository, which holds the `NS` and `DS` records delegating to this one.

## Releases

Merging the release-please pull request publishes a release. The Release workflow
then pushes the images to ECR and GHCR and applies `stack/` with that version.
The API is unavailable for a few seconds while its container is replaced. To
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

4. Apply the whole stack. The downloader then fetches the elevation data and the
   forecasts, which takes a while; until then the API answers `503`.

## Operating

- Logs are in CloudWatch under `/tawhiri-prod/api` and `/tawhiri-prod/ingest`.
- There is no SSH. Use `aws ssm start-session --target <instance_id output>`.
- The instance keeps the AMI it was created with. To patch it, run
  `terraform apply -replace=module.api.aws_instance.this`; the data volume is kept.
