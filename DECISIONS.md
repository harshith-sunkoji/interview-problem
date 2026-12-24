# Decisions & Shortcuts

## Key design decisions

1. **Separate Express API (`apps/api`) and Next.js frontend (`apps/web`)**
   - Keeps ingestion, Prisma transactions, and RBAC enforcement cleanly decoupled from the UI, simplifies Supertest integration testing, and allows the API to scale independently on Cloud Run.
2. **Exact decimal math (`DECIMAL(14,2)` + `decimal.js`)**
   - Monetary values never pass through JS floating-point arithmetic during ingestion, conflict equality checks, or alert threshold evaluation.
3. **Dual-table claim storage (`claim_versions` + `current_claims`)**
   - `claim_versions` stores every immutable accepted version for audit and member drill-down. `current_claims` stores only the highest version per `(group_id, claim_id)` so spend aggregation stays fast and exact.
4. **Database-enforced alert idempotency**
   - `alerts` has a unique constraint on `(group_id, member_id, policy_id, threshold_pct)`. Crossing multiple thresholds in one file inserts each row with `skipDuplicates: true`, guaranteeing "alert at most once" even across reversals and re-crossings.
5. **Group advisory lock per upload transaction**
   - `pg_advisory_xact_lock` on a deterministic hash of `group_id` prevents two simultaneous uploads for the same group from racing on `current_claims` updates or alert creation.
6. **Layout auto-detection from CSV headers**
   - Rather than hardcoding `GA` → layout 1 and `GB` → layout 2, `csvParser.ts` inspects normalized headers after skipping leading `#` comment lines. This handles unseen future groups using either TPA format.
7. **`TRAILER` rows and out-of-window claims**
   - TPA One `TRAILER` rows are skipped silently (not reported as errors).
   - Claims whose `service_date` falls outside all policy years (e.g., `GA_2026-01.csv` has `12/2025` service dates) are stored in `claim_versions` and `current_claims` with `policy_id = NULL` so they are auditable but excluded from spend totals.
8. **Same-version conflicts reject only the conflicting row**
   - If `(group_id, claim_id, version)` already exists with different canonical values (`member_id`, `service_date`, `paid_date`, `paid_amount`, `status`, `diagnosis_code`), that row is recorded in `claim_upload_errors` and skipped while valid rows in the same file still process.
9. **Unauthorized group access returns `403`**
   - Returning `403` clearly distinguishes RBAC denial from missing data (`404`). (For high-security multi-tenant portals, returning `404` to hide group ID existence is a valid alternative.)
10. **JWT in `httpOnly`, `SameSite=Lax` cookies**
    - Avoids exposing session tokens to client-side JavaScript (`localStorage`). `Authorization: Bearer` is also accepted by the middleware to make automated tests and API clients convenient.
11. **Analyst operational views (`Claims Explorer`, `Members`, `Policies & Lasers`)**
    - Added cross-group analyst endpoints (`GET /api/claims`, `GET /api/members`, `GET /api/policies`, `POST /api/lasers`, `DELETE /api/lasers/:laserId`) all gated by `requireAuth` + `requireAnalyst`.
    - `GET /api/reports/summary` remains available at the API layer, while the UI sidebar exposes **Members** (`/members`) instead of a separate Reports page.
12. **Unwrapped rejected-row inspection in Upload History**
    - `ErrorsTable` renders every `rawRow` field as wrapped `key: value` pills rather than a truncated JSON string so analysts can immediately spot invalid fields (such as `"Paid Amount": "N/A"` or conflicting duplicates).

## Shortcut list

| Shortcut | Why acceptable now | What could go wrong | Trigger to fix | Rough fix cost |
|---|---|---|---|---|
| **In-memory upload via `multer.memoryStorage()`** (50 MB cap) | Current CSV files are ~20–50 KB each. | Very large files (200k+ rows / 100+ MB) spike API memory and risk OOM. | Files > 10 MB or 100k+ rows arrive regularly. | ~0.5 day: stream to GCS/tmp + `csv-parse` stream + batch `createMany`. |
| **Single-row DB roundtrips inside ingestion loop** | ~250 rows/file finishes in tens of milliseconds. | 200k-row uploads will take minutes and hit transaction timeout. | Upload latency > 5 seconds or 200k-row requirement. | ~1–2 days: preload existing versions in chunks, bulk `INSERT`, move ingestion to async worker queue. |
| **JS `Number()` aggregation in read-only analyst summary routes** | Core ingestion, conflict checks, and threshold alerts use exact `DECIMAL(14,2)` + `decimal.js`. Summary routes (`/api/claims`, `/api/members`, `/api/reports/summary`) sum small result sets in JS. | Minor floating-point drift possible at massive scale or sub-cent edge cases. | Moving reporting/billing exports to production. | ~2 hours: push sums into SQL `SUM()` / `decimal.js`. |
| **Laser changes do not retroactively re-evaluate alerts** | `POST /api/lasers` and `DELETE /api/lasers/:laserId` update the `lasers` table immediately (reflected in spend calculations on next fetch). | Existing historical alerts remain untouched after a laser override is added or removed. | Analysts frequently modify lasers mid-year and expect automatic alert sync. | ~0.5 day: re-run threshold evaluation inside the laser mutation transaction. |
| **Cross-group `/api/claims` capped at 250 returned rows without cursor pagination** | Keeps initial payload small for demo volumes. | Analysts cannot page past the first 250 claims without narrowing filters. | Claim counts exceed a few hundred rows. | ~0.5 day: add DB-level pagination (`limit`/`cursor`) and SQL `ILIKE` search. |
| **No `TRAILER` checksum verification** | `TRAILER` row is skipped cleanly as non-claim footer. | Truncated files could load partially without warning. | First truncated/corrupted TPA delivery. | ~2 hours: compare parsed row count and total amount against `TRAILER` values and warn/reject on mismatch. |
| **No refresh token / token revocation list** | 12-hour JWT expiry is simple for a take-home demo. | Compromised token remains valid up to 12 hours; role changes wait until next login (though DB group lookup is already live). | Production onboarding or SOC 2/HIPAA review. | ~0.5 day: short-lived access token + server-side session/refresh table. |
| **No Cloud Armor / Private VPC IP on Cloud SQL in Terraform** | Minimal readable Terraform for review; no live apply performed. | Publicly reachable DB/API surface if applied verbatim. | Before any real GCP deployment. | ~0.5 day: private VPC connector, private IP Cloud SQL, Cloud Armor WAF, CMEK. |
| **CORS / `NEXT_PUBLIC_API_URL` baked at Docker build time** | Clean for local `docker compose up --build`. | Changing API URL per environment requires rebuilding the web image. | Promoting one built image across staging → prod. | ~2 hours: runtime env config or reverse proxy routing `/api` on same origin. |
| **Static seed password (`Password123!`)** | Convenient for evaluators running `docker compose up --build`. | Obviously unsafe outside local development. | Any shared/staging environment. | ~1 hour: force SSO/OIDC or password reset flow; disable seeding in prod. |
| **No automated E2E Playwright test** | Core rules and RBAC are covered by Vitest + Supertest. | UI regressions (e.g., modal/filter wiring) aren't caught automatically in CI. | Team grows or frequent UI releases. | ~0.5 day: add 1 Playwright spec covering login → upload → alert ack → broker isolation. |
| **Simple `prisma.claimUpload.create` inside main transaction** | Keeps schema and error reporting atomic. | If an unexpected exception rolls back the whole file, no failed-upload audit row remains. | Need forensic trail of crashed uploads. | ~2 hours: create upload record in `pending` state outside tx, mark `failed` on catch. |
