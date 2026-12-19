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

variable "records_table_arns" {
  description = "The tables that plans, flight sets and flights are kept in."
  type        = list(string)
}

variable "records_location" {
  description = "The value of TAWHIRI_RECORDS."
  type        = string
}

variable "assistant_model" {
  description = "The value of TAWHIRI_ASSISTANT_MODEL, a Bedrock inference profile id. Empty turns the assistant off."
  type        = string
}
