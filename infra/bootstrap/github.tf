resource "aws_iam_openid_connect_provider" "this" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]

  lifecycle {
    ignore_changes = [thumbprint_list]
  }
}

locals {
  github_owner      = split("/", var.github_repository)[0]
  github_repository = split("/", var.github_repository)[1]
}

data "aws_iam_policy_document" "github_assume" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.this.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:repository"
      values   = [var.github_repository]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:environment"
      values   = [var.github_environment]
    }

    # IAM refuses a GitHub trust policy without a `sub` condition. The wildcards admit the numeric IDs
    # GitHub may embed; the exact claims above are what restrict access.
    condition {
      test     = "StringLike"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:${local.github_owner}*/${local.github_repository}*:environment:${var.github_environment}"]
    }
  }
}

data "aws_iam_policy_document" "github_deploy" {
  statement {
    sid = "ManageStack"

    actions = [
      "acm:*",
      "cloudfront:*",
      "dynamodb:*",
      "ec2:*",
      "ecr:*",
      "ecs:*",
      "iam:*",
      "kms:*",
      "lambda:*",
      "logs:*",
      "route53:*",
      "scheduler:*",
      "wafv2:*",
    ]

    resources = ["*"]
  }

  statement {
    sid       = "UploadSite"
    actions   = ["s3:PutObject"]
    resources = ["arn:aws:s3:::${local.name}-web-${var.account_id}/*"]
  }

  statement {
    sid = "ManageBuckets"

    actions = [
      "s3:CreateBucket",
      "s3:DeleteBucket",
      "s3:DeleteBucketPolicy",
      "s3:DeleteObject",
      "s3:DeleteObjectVersion",
      "s3:Get*",
      "s3:List*",
      "s3:PutBucket*",
      "s3:PutEncryptionConfiguration",
      "s3:PutLifecycleConfiguration",
    ]

    resources = [
      "arn:aws:s3:::${local.name}-data-${var.account_id}",
      "arn:aws:s3:::${local.name}-data-${var.account_id}/*",
      "arn:aws:s3:::${local.name}-web-${var.account_id}",
      "arn:aws:s3:::${local.name}-web-${var.account_id}/*",
    ]
  }

  statement {
    sid       = "TerraformState"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:ListBucket"]
    resources = [aws_s3_bucket.this.arn, "${aws_s3_bucket.this.arn}/*"]
  }
}

resource "aws_iam_role" "this" {
  name                 = "${local.name}-github-deploy"
  description          = "Assumed by GitHub Actions to deploy ${local.name}"
  assume_role_policy   = data.aws_iam_policy_document.github_assume.json
  max_session_duration = 3600
}

resource "aws_iam_role_policy" "this" {
  name   = "deploy"
  role   = aws_iam_role.this.id
  policy = data.aws_iam_policy_document.github_deploy.json
}
