output "instance" {
  value = {
    id          = aws_instance.this.id
    arn         = aws_instance.this.arn
    private_dns = aws_instance.this.private_dns
  }
}
