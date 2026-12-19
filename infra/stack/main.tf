terraform {
  required_version = ">= 1.11"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  backend "s3" {}
}

provider "aws" {
  region              = var.region
  allowed_account_ids = [var.account_id]

  default_tags {
    tags = {
      Project     = "Tawhiri"
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}

locals {
  name       = "tawhiri-${var.environment}"
  host       = var.environment == "prod" ? "tawhiri" : "tawhiri-${var.environment}"
  zone_name  = "${local.host}.${var.base_domain}"
  api_domain = "api.${local.zone_name}"
  images = {
    for component, repository in data.aws_ecr_repository.this :
    component => "${repository.repository_url}:${var.image_tag}"
  }
}

data "aws_ecr_repository" "this" {
  for_each = toset(["api", "ingest"])

  name = "${local.name}/${each.key}"
}

module "dns" {
  source = "../modules/dns"

  name      = local.name
  zone_name = local.zone_name
}

module "network" {
  source = "../modules/network"

  name = local.name
}

module "data" {
  source = "../modules/data"

  name = local.name
}

module "records" {
  source = "../modules/records"

  name = local.name
}

module "api" {
  source = "../modules/api"

  name               = local.name
  image              = local.images.api
  memory             = var.api_memory
  data_bucket_arn    = module.data.bucket_arn
  data_location      = module.data.location
  records_table_arns = module.records.table_arns
  records_location   = module.records.location
}

module "ingest" {
  source = "../modules/ingest"

  name              = local.name
  region            = var.region
  image             = local.images.ingest
  cpu               = var.ingest_cpu
  memory            = var.ingest_memory
  data_bucket_arn   = module.data.bucket_arn
  data_location     = module.data.location
  distribution_id   = module.cdn.distribution_id
  distribution_arn  = module.cdn.distribution_arn
  subnet_id         = module.network.subnet_id
  security_group_id = module.network.security_group_id
}

module "api_certificate" {
  source = "../modules/certificate"

  domain_name = local.api_domain
  zone_id     = module.dns.zone_id
}

module "cdn" {
  source = "../modules/cdn"

  name            = local.name
  domain_name     = local.api_domain
  certificate_arn = module.api_certificate.arn
  zone_id         = module.dns.zone_id
  origin_domain   = module.api.url_domain
  function_name   = module.api.function_name
  rate_limit      = var.rate_limit
}

module "api_access_logs" {
  source = "../modules/access_logs"

  name             = "${local.name}-api"
  distribution_arn = module.cdn.distribution_arn
}

module "web_certificate" {
  source = "../modules/certificate"

  domain_name = local.zone_name
  zone_id     = module.dns.zone_id
}

module "web" {
  source = "../modules/web"

  name            = local.name
  domain_name     = local.zone_name
  zone_id         = module.dns.zone_id
  certificate_arn = module.web_certificate.arn
  api_origin      = "https://${local.api_domain}"
}

module "web_access_logs" {
  source = "../modules/access_logs"

  name             = "${local.name}-web"
  distribution_arn = module.web.distribution_arn
}

# The API's certificate moved out of the cdn module so the site could share the code.
moved {
  from = module.cdn.aws_acm_certificate.this
  to   = module.api_certificate.aws_acm_certificate.this
}

moved {
  from = module.cdn.aws_route53_record.validation
  to   = module.api_certificate.aws_route53_record.validation
}

moved {
  from = module.cdn.aws_acm_certificate_validation.this
  to   = module.api_certificate.aws_acm_certificate_validation.this
}
