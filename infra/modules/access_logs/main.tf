# CloudFront is a global service, and delivers its logs from us-east-1.
locals {
  region = "us-east-1"
}

resource "aws_cloudwatch_log_group" "this" {
  region = local.region

  name              = "/aws/vendedlogs/cloudfront/${var.name}"
  retention_in_days = 30
}

resource "aws_cloudwatch_log_delivery_source" "this" {
  region = local.region

  name         = var.name
  log_type     = "ACCESS_LOGS"
  resource_arn = var.distribution_arn
}

resource "aws_cloudwatch_log_delivery_destination" "this" {
  region = local.region

  name          = var.name
  output_format = "json"

  delivery_destination_configuration {
    destination_resource_arn = aws_cloudwatch_log_group.this.arn
  }
}

resource "aws_cloudwatch_log_delivery" "this" {
  region = local.region

  delivery_source_name     = aws_cloudwatch_log_delivery_source.this.name
  delivery_destination_arn = aws_cloudwatch_log_delivery_destination.this.arn
}
