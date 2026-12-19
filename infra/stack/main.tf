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
  name      = "tawhiri-${var.environment}"
  host      = var.environment == "prod" ? "tawhiri" : "tawhiri-${var.environment}"
  zone_name = "${local.host}.${var.base_domain}"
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
  assistant_model    = var.assistant_model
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

module "certificate" {
  source = "../modules/certificate"

  domain_name = local.zone_name
  zone_id     = module.dns.zone_id
}

module "cdn" {
  source = "../modules/cdn"

  name                           = local.name
  domain_name                    = local.zone_name
  certificate_arn                = module.certificate.arn
  zone_id                        = module.dns.zone_id
  origin_domain                  = module.api.url_domain
  function_name                  = module.api.function_name
  rate_limit                     = var.rate_limit
  web_origin_domain              = module.web.bucket_domain_name
  web_origin_access_control_id   = module.web.origin_access_control_id
  web_response_headers_policy_id = module.web.response_headers_policy_id
}

module "web" {
  source = "../modules/web"

  name             = local.name
  distribution_arn = module.cdn.distribution_arn
}

module "access_logs" {
  source = "../modules/access_logs"

  name             = local.name
  distribution_arn = module.cdn.distribution_arn
}

moved {
  from = module.web.aws_cloudfront_distribution.this
  to   = module.cdn.aws_cloudfront_distribution.site
}

moved {
  from = module.web.aws_route53_record.this
  to   = module.cdn.aws_route53_record.site
}

moved {
  from = module.web_certificate
  to   = module.certificate
}
