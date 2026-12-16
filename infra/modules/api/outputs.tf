output "function_name" {
  value = aws_lambda_function.this.function_name
}

output "url_domain" {
  value = trimsuffix(trimprefix(aws_lambda_function_url.this.function_url, "https://"), "/")
}
