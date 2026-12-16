locals {
  services = {
    api = {
      cpu    = 1536
      memory = 1536
      container = {
        command = [
          "uvicorn", "--factory", "tawhiri.api.app:create_app",
          "--host", "0.0.0.0", "--port", tostring(var.port), "--workers", tostring(var.workers),
        ]
        portMappings = [{ containerPort = var.port, hostPort = var.port, protocol = "tcp" }]
        healthCheck = {
          command     = ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:${var.port}/api/v2/openapi.json', timeout=5)"]
          interval    = 30
          timeout     = 10
          retries     = 3
          startPeriod = 30
        }
      }
      read_only_data = true
    }
    ingest = {
      cpu            = 512
      memory         = 3072
      container      = { portMappings = [] }
      read_only_data = false
    }
  }
}

resource "aws_ecs_task_definition" "this" {
  for_each = local.services

  family       = "${var.name}-${each.key}"
  network_mode = "bridge"

  volume {
    name      = "data"
    host_path = local.data_path
  }

  container_definitions = jsonencode([merge(local.ecs_defaults, local.hardening, each.value.container, {
    name              = each.key
    image             = var.images[each.key]
    essential         = true
    cpu               = each.value.cpu
    memoryReservation = each.value.memory
    logConfiguration  = local.log_configuration[each.key]
    mountPoints = [{
      sourceVolume  = "data"
      containerPath = local.data_path
      readOnly      = each.value.read_only_data
    }]
  })])
}

# One instance with a fixed port and one downloader at a time, so a deployment stops the old task first.
resource "aws_ecs_service" "this" {
  for_each = local.services

  name            = each.key
  cluster         = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.this[each.key].arn
  desired_count   = 1

  deployment_minimum_healthy_percent = 0
  deployment_maximum_percent         = 100
  wait_for_steady_state              = true

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  depends_on = [aws_volume_attachment.this]
}
