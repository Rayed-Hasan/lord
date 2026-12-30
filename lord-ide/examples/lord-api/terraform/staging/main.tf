# Staging deployment record for the narrow-stack demo.
# terraform_data keeps this provider-free: the resource records the intended
# staging state so `terraform plan`/`apply` produce a real, reviewable diff.

resource "terraform_data" "staging_deployment" {
  input = {
    environment = var.environment
    api_version = var.api_version
    endpoint    = "http://localhost:8080"
    metrics     = "http://localhost:9090"
  }
}
