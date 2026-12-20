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

variable "api_memory" {
  description = "Memory of the API function in MB. CPU is allocated in proportion."
  type        = number
  default     = 3538
}

variable "assistant_model" {
  description = "Bedrock inference profile that drafts flight plans from a description. Empty turns the assistant off."
  type        = string
  default     = "eu.anthropic.claude-haiku-4-5-20251001-v1:0"
}

variable "ingest_cpu" {
  description = "Fargate CPU units of the downloader."
  type        = number
  default     = 2048
}

variable "ingest_memory" {
  description = "Fargate memory of the downloader in MB."
  type        = number
  default     = 8192
}

variable "rate_limit" {
  description = "Requests allowed from one IP address in five minutes."
  type        = number
  default     = 1000
}
