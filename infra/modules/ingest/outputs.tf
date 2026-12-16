output "run_command" {
  description = "Runs the downloader now instead of waiting for the schedule."
  value = join(" ", [
    "aws ecs run-task --cluster ${aws_ecs_cluster.this.name}",
    "--task-definition ${aws_ecs_task_definition.this.family} --launch-type FARGATE",
    "--network-configuration 'awsvpcConfiguration={subnets=[${var.subnet_id}],securityGroups=[${var.security_group_id}],assignPublicIp=ENABLED}'",
  ])
}
