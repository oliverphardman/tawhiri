variable "name" {
  description = "Prefix for resource names."
  type        = string
}

variable "region" {
  description = "Region of the log groups."
  type        = string
}

variable "images" {
  description = "Container image of each component, keyed by api and ingest."
  type        = map(string)
}

variable "port" {
  description = "Port the API listens on."
  type        = number
}

variable "workers" {
  description = "Number of API worker processes."
  type        = number
}

variable "instance_type" {
  description = "Instance that runs both services."
  type        = string
}

variable "data_volume_size" {
  description = "Size in GB of the data volume."
  type        = number
}

variable "subnet_id" {
  type = string
}

variable "availability_zone" {
  description = "Zone of the subnet, for the data volume."
  type        = string
}

variable "security_group_id" {
  type = string
}
