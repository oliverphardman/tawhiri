variable "environment" {
  description = "Environment name. prod is served from tawhiri.<base_domain>, others from tawhiri-<env>."
  type        = string

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,15}$", var.environment))
    error_message = "environment must be lower-case letters, digits and dashes, 2-16 characters."
  }
}

variable "account_id" {
  description = "AWS account this environment lives in, so a stale profile cannot apply elsewhere."
  type        = string

  validation {
    condition     = can(regex("^[0-9]{12}$", var.account_id))
    error_message = "account_id must be a 12-digit AWS account ID."
  }
}

variable "image_tag" {
  description = "Version of the container images to run, e.g. 2.1.0."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$", var.image_tag))
    error_message = "image_tag must be a valid container image tag."
  }
}

variable "region" {
  description = "Region the workload runs in."
  type        = string
  default     = "eu-west-2"
}

variable "base_domain" {
  description = "Parent domain of the environment's zone."
  type        = string
  default     = "oliverhardman.dev"
}

variable "instance_type" {
  description = "x86-64 instance that runs the API and the downloader."
  type        = string
  default     = "m7i-flex.large"
}

variable "data_volume_size" {
  description = "Size in GB of the forecast and elevation volume."
  type        = number
  default     = 200
}

variable "api_workers" {
  description = "Number of API worker processes."
  type        = number
  default     = 4
}

variable "rate_limit" {
  description = "Requests allowed from one IP address in five minutes."
  type        = number
  default     = 1000
}
