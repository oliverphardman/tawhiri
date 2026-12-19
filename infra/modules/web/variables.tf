variable "name" {
  description = "Prefix for resource names."
  type        = string
}

variable "distribution_arn" {
  description = "The only distribution that may read the bucket."
  type        = string
}
