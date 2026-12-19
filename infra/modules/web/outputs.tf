output "bucket" {
  value = aws_s3_bucket.this.id
}

output "bucket_domain_name" {
  value = aws_s3_bucket.this.bucket_regional_domain_name
}

output "origin_access_control_id" {
  value = aws_cloudfront_origin_access_control.this.id
}

output "response_headers_policy_id" {
  value = aws_cloudfront_response_headers_policy.this.id
}
