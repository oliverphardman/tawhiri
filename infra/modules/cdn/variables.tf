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

variable "vpc_id" {
  type = string
}

variable "security_group_id" {
  description = "Security group of the instance."
  type        = string
}

variable "instance" {
  description = "Instance that serves the API."
  type = object({
    arn         = string
    private_dns = string
  })
}

variable "port" {
  description = "Port the API listens on."
  type        = number
}

variable "rate_limit" {
  description = "Requests allowed from one IP address in five minutes."
  type        = number
}
