output "table_arns" {
  value = [for table in aws_dynamodb_table.this : table.arn]
}

output "location" {
  description = "The value of TAWHIRI_RECORDS."
  value       = "dynamodb://${var.name}"
}
