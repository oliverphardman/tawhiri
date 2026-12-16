output "bucket_arn" {
  value = aws_s3_bucket.this.arn
}

output "location" {
  description = "The value of TAWHIRI_DATA."
  value       = "s3://${aws_s3_bucket.this.id}"
}
