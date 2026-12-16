output "bucket" {
  value = aws_s3_bucket.this.id
}

output "distribution_arn" {
  value = aws_cloudfront_distribution.this.arn
}
