# Production Architecture (50 Insurers, 5M Members, 100M Claim Rows/Year)

At ~100M rows/year (~275k rows/day on average, spiking on monthly TPA cutoffs), the single-process Express + synchronous upload design needs targeted changes while preserving the core versioning and alert invariants.

## 1. Multi-Tenancy & Data Isolation
- **Tenant model:** Add `tenant_id` (insurer) to all domain tables (`groups`, `policies`, `members`, `lasers`, `claim_versions`, `current_claims`, `alerts`, `users`).
- **Defense in depth:** Enforce tenant + broker group scoping both in the API authorization layer **and** via PostgreSQL **Row-Level Security (RLS)** using `SET LOCAL app.tenant_id`. Large enterprise insurers can optionally get dedicated DB instances (silo model).

## 2. Security & Health Data (HIPAA / PHI)
- **Transport & storage:** TLS 1.3 everywhere; Cloud SQL Private IP + VPC Connector (no public DB endpoint); CMEK encryption at rest for Postgres, GCS buckets, and backups.
- **Identity & access:** Replace static passwords with OIDC/SAML SSO + MFA, short-lived access tokens with refresh rotation, and strict RBAC/ABAC.
- **Auditability:** Immutable append-only audit log (BigQuery or dedicated audit table) capturing every PHI read (member drill-down), upload, and alert acknowledgement. Zero PHI in application logs or error messages.
- **Compliance:** Execute BAAs with GCP and any email/observability vendors; run Cloud Armor WAF and automated dependency/SAST scanning in CI.

## 3. Scaling Ingestion & Queries
- **Async upload pipeline:** API validates auth, streams raw CSV directly to **GCS**, records an upload job (`pending`), and publishes a message to **Pub/Sub** (or Cloud Tasks).
- **Streaming workers:** Horizontally scaled Cloud Run Jobs/workers stream CSV rows from GCS, bulk-stage into an unlogged/temp table using `COPY`, then merge into `claim_versions` and `current_claims` in set-based SQL batches (10k–50k rows per chunk). This easily handles 200k–1M row files without OOM or lock contention.
- **Partitioning & indexing:** Partition `claim_versions` by `(tenant_id)` or `service_date` month. Keep `current_claims` indexed on `(tenant_id, group_id, policy_id, member_id)` for fast spend rollups.
- **Read path:** Pre-compute or incrementally maintain a `member_policy_spend` summary table updated at the end of each batch, and route heavy dashboard reads to a PostgreSQL read replica.
- **Alert delivery:** Use a transactional **outbox table** populated inside the threshold-check transaction; a separate worker dispatches email/webhook/case-management notifications with idempotent retry keys.

## 4. Observability
- Structured JSON logs (Cloud Logging) keyed by `request_id`, `tenant_id`, `upload_id` (no PHI).
- OpenTelemetry traces across API → Pub/Sub → worker → Postgres.
- SLO metrics & alerts: upload processing lag (`p95`), rejected-row spike rate per TPA layout, dead-letter queue depth, API `5xx` rate, and DB connection saturation (use PgBouncer / Cloud SQL Proxy pooling).

## 5. Deployment & Reliability
- **CI/CD:** Promote immutable SHA-tagged container images from Artifact Registry through `dev → staging → prod` with automated integration/RLS tests.
- **Zero-downtime migrations:** Expand-and-contract schema changes (run migrations as a dedicated Cloud Run Job before rolling traffic).
- **Traffic management:** Cloud Run gradual canary rollouts with automatic rollback on elevated error rates.
- **DR:** Point-in-time recovery (PITR) + regional HA primary/standby Cloud SQL + cross-region encrypted backup copies, tested quarterly.
