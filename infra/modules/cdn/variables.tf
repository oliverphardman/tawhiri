variable "name" {
  description = "Prefix for resource names."
  type        = string
}

variable "domain_name" {
  description = "Hostname the API is served on."
  type        = string
}

variable "zone_id" {
  description = "Hosted zone that holds the hostname."
  type        = string
}

variable "certificate_arn" {
  description = "Certificate for the hostname, in us-east-1."
  type        = string
}

variable "origin_domain" {
  description = "Hostname of the function URL."
  type        = string
}

variable "function_name" {
  description = "Function that CloudFront may invoke."
  type        = string
}

variable "rate_limit" {
  description = "Requests allowed from one IP address in five minutes."
  type        = number
}
