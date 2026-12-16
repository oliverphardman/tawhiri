variable "name" {
  description = "Prefix for resource names."
  type        = string
}

variable "region" {
  description = "Region of the log group."
  type        = string
}

variable "image" {
  description = "Container image of the downloader."
  type        = string
}

variable "cpu" {
  description = "Fargate CPU units."
  type        = number
}

variable "memory" {
  description = "Fargate memory in MB."
  type        = number
}

variable "data_bucket_arn" {
  type = string
}

variable "data_location" {
  description = "The value of TAWHIRI_DATA."
  type        = string
}

variable "subnet_id" {
  type = string
}

variable "security_group_id" {
  type = string
}

variable "distribution_id" {
  description = "The API's CloudFront distribution, to invalidate when data changes."
  type        = string
}

variable "distribution_arn" {
  type = string
}
