# Plans, flight sets and flights are kept until they expire, so they are not backed up.
resource "aws_dynamodb_table" "this" {
  for_each = toset(["plans", "flight-sets", "flights"])

  name         = "${var.name}-${each.key}"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "id"

  attribute {
    name = "id"
    type = "S"
  }

  ttl {
    attribute_name = "expires_at"
    enabled        = true
  }
}
