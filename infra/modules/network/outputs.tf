output "vpc_id" {
  value = aws_vpc.this.id
}

output "subnet_id" {
  value = aws_subnet.this.id

  depends_on = [aws_route_table_association.this]
}

output "availability_zone" {
  value = aws_subnet.this.availability_zone
}

output "security_group_id" {
  value = aws_security_group.this.id
}
