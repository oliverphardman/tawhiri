variable "domain_name" {
  description = "Hostname the certificate is for."
  type        = string
}

variable "zone_id" {
  description = "Hosted zone that holds the hostname."
  type        = string
}
