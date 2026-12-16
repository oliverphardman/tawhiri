# Depends on the validation, so that nothing uses the certificate before it is issued.
output "arn" {
  value = aws_acm_certificate_validation.this.certificate_arn
}
