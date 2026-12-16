output "github_deploy_role_arn" {
  description = "Set as the AWS_ROLE variable of the GitHub environment."
  value       = aws_iam_role.this.arn
}

output "repository_urls" {
  value = { for name, repository in aws_ecr_repository.this : name => repository.repository_url }
}
