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
      Project     = "tawhiri"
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
  api_port   = 8000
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

module "api" {
  source = "../modules/api"

  name              = local.name
  region            = var.region
  images            = { for key, repository in data.aws_ecr_repository.this : key => "${repository.repository_url}:${var.image_tag}" }
  port              = local.api_port
  workers           = var.api_workers
  instance_type     = var.instance_type
  data_volume_size  = var.data_volume_size
  subnet_id         = module.network.subnet_id
  availability_zone = module.network.availability_zone
  security_group_id = module.network.security_group_id
}

module "cdn" {
  source = "../modules/cdn"

  name              = local.name
  domain_name       = local.api_domain
  zone_id           = module.dns.zone_id
  vpc_id            = module.network.vpc_id
  security_group_id = module.network.security_group_id
  instance          = module.api.instance
  port              = local.api_port
  rate_limit        = var.rate_limit
}
