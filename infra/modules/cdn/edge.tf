# The origin access control signs requests to the function URL, and a POST must carry the SHA-256 of
# its body for that. CloudFront cannot compute it, so this adds it for clients that do not send one.
# Bodies over 1 MB are truncated at the edge and so fail; the API accepts far less.
data "archive_file" "this" {
  type        = "zip"
  source_file = "${path.module}/edge/payload_hash.js"
  output_path = "${path.module}/edge/payload_hash.zip"
}

data "aws_iam_policy_document" "edge_assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com", "edgelambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "this" {
  name               = "${var.name}-payload-hash"
  assume_role_policy = data.aws_iam_policy_document.edge_assume.json
}

resource "aws_iam_role_policy_attachment" "this" {
  role       = aws_iam_role.this.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

# Functions at the edge must be in us-east-1.
resource "aws_lambda_function" "this" {
  region = "us-east-1"

  function_name    = "${var.name}-payload-hash"
  role             = aws_iam_role.this.arn
  runtime          = "nodejs22.x"
  handler          = "payload_hash.handler"
  filename         = data.archive_file.this.output_path
  source_code_hash = data.archive_file.this.output_base64sha256
  publish          = true
}
