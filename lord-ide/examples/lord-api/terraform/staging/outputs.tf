output "environment" {
  value = terraform_data.staging_deployment.output.environment
}

output "api_version" {
  value = terraform_data.staging_deployment.output.api_version
}

output "endpoint" {
  value = terraform_data.staging_deployment.output.endpoint
}

output "metrics" {
  value = terraform_data.staging_deployment.output.metrics
}
