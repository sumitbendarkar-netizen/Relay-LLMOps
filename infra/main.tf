terraform {
  required_version = ">= 1.5.0"
  required_providers {
    docker = {
      source  = "kreuzwerker/docker"
      version = "~> 3.6"
    }
  }
}

provider "docker" {}

variable "port" {
  type        = number
  default     = 7860
  description = "Host port for the local inference endpoint"
}

locals {
  root    = abspath("${path.module}/..")
  release = jsondecode(file("${local.root}/artifacts/report.json"))
}

resource "docker_image" "api" {
  name = "relay-support:${local.release.id}"
  build {
    context = local.root
  }
  triggers = {
    source = sha256(join("", [for f in ["Dockerfile", "requirements-api.txt", "relay/api.py", "relay/model.py", "relay/release.py", "artifacts/report.json"] : filesha256("${local.root}/${f}")]))
  }
  lifecycle {
    precondition {
      condition     = local.release.decision.passed
      error_message = "Train an approved checkpoint before building the container."
    }
  }
}

resource "docker_container" "api" {
  name    = "relay-support"
  image   = docker_image.api.image_id
  restart = "unless-stopped"
  ports {
    internal = 7860
    external = var.port
    ip       = "127.0.0.1"
  }
}

output "api_docs" {
  value = "http://127.0.0.1:${var.port}/docs"
}
