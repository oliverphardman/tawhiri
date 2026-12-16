variable "name" {
  description = "Prefix for resource names."
  type        = string
}

variable "distribution_arn" {
  description = "CloudFront distribution whose requests are logged."
  type        = string
}
