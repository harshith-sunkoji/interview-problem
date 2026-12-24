# Enable required GCP APIs
resource "google_project_service" "services" {
  for_each = toset([
    "run.googleapis.com",
    "sqladmin.googleapis.com",
    "artifactregistry.googleapis.com",
    "secretmanager.googleapis.com",
    "iam.googleapis.com",
  ])
  service            = each.key
  disable_on_destroy = false
}

# Artifact Registry for API and Web container images
resource "google_artifact_registry_repository" "stoploss" {
  location      = var.region
  repository_id = "stoploss-${var.environment}"
  format        = "DOCKER"
  description   = "Container images for Stop-Loss Claims Monitor"
  depends_on    = [google_project_service.services]
}

# Dedicated least-privilege runtime service account for the API
resource "google_service_account" "api_sa" {
  account_id   = "stoploss-api-${var.environment}"
  display_name = "Stop-Loss API Cloud Run Service Account"
}

resource "google_project_iam_member" "api_sql_client" {
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:${google_service_account.api_sa.email}"
}

resource "google_project_iam_member" "api_secret_accessor" {
  project = var.project_id
  role    = "roles/secretmanager.secretAccessor"
  member  = "serviceAccount:${google_service_account.api_sa.email}"
}

# Generated secrets stored in Secret Manager
resource "random_password" "db_password" {
  length  = 24
  special = false
}

resource "random_password" "jwt_secret" {
  length  = 48
  special = false
}

resource "google_secret_manager_secret" "database_url" {
  secret_id = "stoploss-${var.environment}-database-url"
  replication {
    auto {}
  }
  depends_on = [google_project_service.services]
}

resource "google_secret_manager_secret_version" "database_url" {
  secret      = google_secret_manager_secret.database_url.id
  secret_data = "postgresql://stoploss:${random_password.db_password.result}@localhost/stoploss?host=/cloudsql/${google_sql_database_instance.postgres.connection_name}&schema=public"
}

resource "google_secret_manager_secret" "jwt_secret" {
  secret_id = "stoploss-${var.environment}-jwt-secret"
  replication {
    auto {}
  }
  depends_on = [google_project_service.services]
}

resource "google_secret_manager_secret_version" "jwt_secret" {
  secret      = google_secret_manager_secret.jwt_secret.id
  secret_data = random_password.jwt_secret.result
}

# Cloud SQL PostgreSQL 16 instance
resource "google_sql_database_instance" "postgres" {
  name             = "stoploss-pg-${var.environment}"
  database_version = "POSTGRES_16"
  region           = var.region

  settings {
    tier = var.db_tier

    backup_configuration {
      enabled                        = true
      point_in_time_recovery_enabled = true
    }

    insights_config {
      query_insights_enabled = true
    }
  }

  deletion_protection = false # Set true before running in real production
  depends_on          = [google_project_service.services]
}

resource "google_sql_database" "app" {
  name     = "stoploss"
  instance = google_sql_database_instance.postgres.name
}

resource "google_sql_user" "app" {
  name     = "stoploss"
  instance = google_sql_database_instance.postgres.name
  password = random_password.db_password.result
}

# Cloud Run: Express API
resource "google_cloud_run_v2_service" "api" {
  name     = "stoploss-api-${var.environment}"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"

  template {
    service_account = google_service_account.api_sa.email

    scaling {
      min_instance_count = 0
      max_instance_count = 5
    }

    volumes {
      name = "cloudsql"
      cloud_sql_instance {
        instances = [google_sql_database_instance.postgres.connection_name]
      }
    }

    containers {
      image = var.api_image

      ports {
        container_port = 4000
      }

      env {
        name = "DATABASE_URL"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.database_url.secret_id
            version = "latest"
          }
        }
      }

      env {
        name = "JWT_SECRET"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.jwt_secret.secret_id
            version = "latest"
          }
        }
      }

      env {
        name  = "COOKIE_SECURE"
        value = "true"
      }

      env {
        name  = "CORS_ORIGIN"
        value = google_cloud_run_v2_service.web.uri
      }

      volume_mounts {
        name       = "cloudsql"
        mount_path = "/cloudsql"
      }
    }
  }

  depends_on = [
    google_secret_manager_secret_version.database_url,
    google_secret_manager_secret_version.jwt_secret,
    google_project_iam_member.api_sql_client,
    google_project_iam_member.api_secret_accessor,
  ]
}

# Cloud Run: Next.js Web UI
resource "google_cloud_run_v2_service" "web" {
  name     = "stoploss-web-${var.environment}"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"

  template {
    scaling {
      min_instance_count = 0
      max_instance_count = 5
    }

    containers {
      image = var.web_image

      ports {
        container_port = 3000
      }
    }
  }

  depends_on = [google_project_service.services]
}

output "api_url" {
  description = "Deployed Cloud Run API URL"
  value       = google_cloud_run_v2_service.api.uri
}

output "web_url" {
  description = "Deployed Cloud Run Web URL"
  value       = google_cloud_run_v2_service.web.uri
}

output "artifact_registry_repo" {
  description = "Artifact Registry repository name"
  value       = google_artifact_registry_repository.stoploss.name
}
