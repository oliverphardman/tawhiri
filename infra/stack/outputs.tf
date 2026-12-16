output "api_url" {
  value = "https://${local.api_domain}/api/v2"
}

output "name_servers" {
  description = "NS records to add to the parent zone."
  value       = module.dns.name_servers
}

output "ds_record" {
  description = "DS record to add to the parent zone."
  value       = module.dns.ds_record
}

output "run_ingest_command" {
  value = module.ingest.run_command
}

output "web_url" {
  value = "https://${local.zone_name}"
}

output "web_bucket" {
  description = "Where the release workflow uploads the built site."
  value       = module.web.bucket
}

output "api_distribution_id" {
  description = "Whose cache the release workflow clears."
  value       = module.cdn.distribution_id
}
