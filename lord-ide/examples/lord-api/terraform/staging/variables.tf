variable "environment" {
  description = "Target environment for the staging deployment"
  type        = string
  default     = "staging"
}

variable "api_version" {
  description = "Container image tag to deploy"
  type        = string
  default     = "dev"
}
