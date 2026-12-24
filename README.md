# Stop-Loss Claims Monitor

Full-stack application for monitoring specific stop-loss insurance spend across self-funded employer groups. Analysts upload monthly TPA claim extracts, the backend enforces claim versioning and deductible/laser rules in PostgreSQL, and alerts fire once per threshold (50%, 75%, 100%).

## Quick start (`docker compose up --build`)

```bash
cp .env.example .env
docker compose up --build
```

What happens automatically on startup:
1. PostgreSQL 16 starts with a health check.
2. The API container runs `prisma migrate deploy`.
3. The idempotent seed script loads `data/policies.csv`, `data/lasers.csv`, `data/members.csv`, and the three demo users.
4. The Next.js UI runs at **http://localhost:3000** and the Express API runs at **http://localhost:4000**.

### Seeded logins

Default password for all accounts: `Password123!` (configurable via `SEED_PASSWORD`).

| Role | Email | Access |
|---|---|---|
| Analyst | `analyst@example.test` | All groups, upload claim files, acknowledge alerts |
| Broker | `broker.a@example.test` | Group A (`GA`) read-only |
| Broker | `broker.b@example.test` | Group B (`GB`) read-only |

### Local development (without Docker)

Requires **Node.js 22+** and **PostgreSQL 16**:

```bash
cp .env.example .env
npm run setup
npm run dev:api   # Terminal 1 (http://localhost:4000)
npm run dev:web   # Terminal 2 (http://localhost:3000)
```

### Run tests & typecheck

```bash
npm run typecheck
npm run test
```

## Architecture

```mermaid
flowchart LR
  Browser["Next.js + Tailwind UI (apps/web)"] -->|"httpOnly JWT cookie / REST"| API["Express + TypeScript API (apps/api)"]
  API -->|"Prisma ORM"| DB["PostgreSQL 16"]
  API -->|"CSV auto-detect & validate"| Parser["TPA One (GA) & TPA Two (GB) Parsers"]
  CI["GitHub Actions (.github/workflows/ci.yml)"] --> API
  CI --> Browser
  TF["Terraform / GCP (infra/)"] --> Run["Cloud Run + Cloud SQL + Secret Manager"]
```

## What works

- **Auth & RBAC:** JWT stored in an `httpOnly`, `SameSite=Lax` cookie (also accepts `Authorization: Bearer` for tests/CLI). Every group, spend, member drill-down, and alert query is filtered server-side. Brokers receive `403` on unauthorized groups, uploads, and acknowledgements.
- **Multi-layout claim ingestion:** Auto-detects TPA One (`GA_*.csv`, `MM/DD/YYYY`, quoted commas, `PAID`/`REVERSED`, skips `TRAILER`) and TPA Two (`GB_*.csv`, `#` comment lines, `$` amounts, whitespace trimming, `P`/`V`).
- **Claim versioning & idempotency:** Higher version replaces earlier versions; `REVERSED`/`V` zeroes effective amount; older versions arriving late are logged in `claim_versions` without altering `current_claims`; identical re-uploads are no-ops; conflicting same-version rows are rejected and reported.
- **Concurrent upload safety:** Per-group PostgreSQL `pg_advisory_xact_lock` inside the upload transaction prevents race conditions between simultaneous uploads for the same group.
- **Spend, policy years & lasers:** Matches `service_date` (not `paid_date`) to policy year windows; applies member lasers (`A-0007` `$120,000` override); excludes claims outside policy years from spend totals.
- **Alerts:** Raises `50%`, `75%`, and `100%` alerts at most once per `(group, member, policy, threshold)` via DB unique constraint (`skipDuplicates: true`). Multi-threshold jumps create one alert per threshold; reversals keep existing alerts. Analysts acknowledge alerts with a required note.
- **Member drill-down (optional extra):** Clicking **Claims** on any member row shows current claims plus full version history (`v0`, `v1`, upload filename, raw vs effective amount).
- **CI & IaC:** GitHub Actions pipeline (`.github/workflows/ci.yml`) and GCP Terraform (`infra/main.tf`, `infra/variables.tf`).

## Companion documents

- [`DECISIONS.md`](DECISIONS.md) — key design calls and honest shortcut list
- [`AI.md`](AI.md) — AI workflow notes
- [`PRODUCTION.md`](PRODUCTION.md) — scaling to 50 insurers, 5M members, and 100M claim rows/year
- [`STOP_LOSS_RULES.md`](STOP_LOSS_RULES.md) — original business rules
- [`BRIEF.md`](BRIEF.md) — original assignment brief
