data "aws_region" "current" {}

data "aws_caller_identity" "current" {}

locals {
  function_name = "${var.name}-api"
  # A profile id is the model's id behind a geography prefix, such as eu.
  assistant_foundation_model = replace(var.assistant_model, "/^[a-z]+\\./", "")
}

resource "aws_cloudwatch_log_group" "this" {
  name              = "/${var.name}/api"
  retention_in_days = 30
}

data "aws_iam_policy_document" "assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

data "aws_iam_policy_document" "this" {
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.this.arn}:*"]
  }

  statement {
    actions   = ["s3:GetObject"]
    resources = ["${var.data_bucket_arn}/*"]
  }

  statement {
    actions = [
      "dynamodb:GetItem",
      "dynamodb:PutItem",
      "dynamodb:BatchGetItem",
      "dynamodb:BatchWriteItem",
    ]
    resources = var.records_table_arns
  }

  # A plan runs in an invocation of the function that was asked to start it.
  statement {
    actions   = ["lambda:InvokeFunction"]
    resources = ["arn:aws:lambda:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:function:${local.function_name}"]
  }

  # An inference profile routes to the model in each region it covers.
  dynamic "statement" {
    for_each = var.assistant_model == "" ? [] : [1]

    content {
      actions = ["bedrock:InvokeModel"]
      resources = [
        "arn:aws:bedrock:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:inference-profile/${var.assistant_model}",
        "arn:aws:bedrock:*::foundation-model/${local.assistant_foundation_model}",
      ]
    }
  }

  # Bedrock enables an Anthropic model for the account on its first use, through
  # AWS Marketplace, as the role that invokes it. These cannot be scoped to a resource.
  dynamic "statement" {
    for_each = var.assistant_model == "" ? [] : [1]

    content {
      actions   = ["aws-marketplace:ViewSubscriptions", "aws-marketplace:Subscribe"]
      resources = ["*"]
    }
  }

  # Without it, a missing object is reported as access denied.
  statement {
    actions   = ["s3:ListBucket"]
    resources = [var.data_bucket_arn]
  }
}

resource "aws_iam_role" "this" {
  name               = "${var.name}-api"
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

resource "aws_iam_role_policy" "this" {
  name   = "api"
  role   = aws_iam_role.this.id
  policy = data.aws_iam_policy_document.this.json
}

resource "aws_lambda_function" "this" {
  function_name = local.function_name
  role          = aws_iam_role.this.arn
  package_type  = "Image"
  architectures = ["arm64"]
  image_uri     = var.image
  memory_size   = var.memory
  timeout       = 60

  environment {
    variables = {
      TAWHIRI_DATA                 = var.data_location
      TAWHIRI_CACHE_MB             = floor(var.memory / 2)
      TAWHIRI_RECORDS              = var.records_location
      TAWHIRI_ASSISTANT_MODEL      = var.assistant_model
      AWS_LWA_PASS_THROUGH_PATH    = "/api/v2/internal/plans/run"
      AWS_LWA_PORT                 = "8000"
      AWS_LWA_READINESS_CHECK_PATH = "/api/v2/openapi.json"
      AWS_LWA_INVOKE_MODE          = "response_stream"
    }
  }

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.this.name
  }

  depends_on = [aws_iam_role_policy.this]
}

# A plan that failed is marked as such, and running it again would only repeat it.
resource "aws_lambda_function_event_invoke_config" "this" {
  function_name          = aws_lambda_function.this.function_name
  maximum_retry_attempts = 0
}

# Only the CloudFront distribution may call it; see the cdn module's permissions.
resource "aws_lambda_function_url" "this" {
  function_name      = aws_lambda_function.this.function_name
  authorization_type = "AWS_IAM"
  invoke_mode        = "RESPONSE_STREAM"
}
