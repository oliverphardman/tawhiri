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

output "instance_id" {
  description = "For shell access with `aws ssm start-session --target`."
  value       = module.api.instance.id
}
