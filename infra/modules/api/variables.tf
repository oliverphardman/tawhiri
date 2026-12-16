variable "name" {
  description = "Prefix for resource names."
  type        = string
}

variable "image" {
  description = "Container image of the API."
  type        = string
}

variable "memory" {
  description = "Memory in MB. CPU is allocated in proportion; 1769 MB is one vCPU."
  type        = number
}

variable "data_bucket_arn" {
  type = string
}

variable "data_location" {
  description = "The value of TAWHIRI_DATA."
  type        = string
}
