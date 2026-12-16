variable "name" {
  description = "Prefix for resource names."
  type        = string
}

variable "domain_name" {
  description = "Hostname the site is served on."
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

variable "api_origin" {
  description = "The only origin the site may send requests to."
  type        = string
}
