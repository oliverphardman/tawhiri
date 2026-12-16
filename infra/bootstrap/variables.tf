variable "environment" {
  description = "Environment this account hosts. Must match ../stack."
  type        = string
  default     = "prod"
}

variable "account_id" {
  description = "AWS account this environment lives in."
  type        = string
  default     = "965619007778"
}

variable "region" {
  description = "Region for the state bucket and container registry."
  type        = string
  default     = "eu-west-2"
}

variable "github_repository" {
  description = "The owner/name of the repository allowed to deploy."
  type        = string
  default     = "oliverphardman/tawhiri-batch"
}

variable "github_environment" {
  description = "GitHub environment whose jobs may assume the deploy role."
  type        = string
  default     = "Production"
}
