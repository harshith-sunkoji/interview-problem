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
| Analyst | `analyst@example.test` | All groups, upload claim files, acknowledge alerts, manage lasers, cross-group Claims Explorer & Members directory |
| Broker | `broker.a@example.test` | Group A (`GA`) read-only (Member Spend & Alerts) |
| Broker | `broker.b@example.test` | Group B (`GB`) read-only (Member Spend & Alerts) |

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
  Browser["Next.js 15 + Tailwind UI (apps/web)"] -->|"httpOnly JWT cookie / REST"| API["Express + TypeScript API (apps/api)"]
  API -->|"Prisma ORM"| DB["PostgreSQL 16"]
  API -->|"CSV auto-detect & validate"| Parser["TPA One (GA) & TPA Two (GB) Parsers"]
  CI["GitHub Actions (.github/workflows/ci.yml)"] --> API
  CI --> Browser
  TF["Terraform / GCP (infra/)"] --> Run["Cloud Run + Cloud SQL + Secret Manager"]
```

## Frontend Routes & Role Access

| Route | Tab | Access | Purpose |
|---|---|---|---|
| `/login` | Sign In | Public | Email/password sign-in with quick-fill demo accounts |
| `/` | Member Spend | Analyst, Broker (scoped) | Group/policy selector, 4 KPI summary cards, threshold filter pills with live counts, search/sort, progress bars, status badges, and slide-over claim version history drawer |
| `/alerts` | Alerts | Analyst, Broker (scoped) | Open / acknowledged threshold alerts (50%, 75%, 100%); analysts can acknowledge with a required note and quick templates |
| `/claims` | Claims Explorer | Analyst only | Cross-group `CurrentClaim` explorer with filters (`Paid`, `Reversed`, `Adjusted (v2+)`), search by claim/member/diagnosis code, and version history drawer |
| `/members` | Members | Analyst only | Cross-group member roster with relationship & laser filters, paid spend totals, open alert counts, and slide-over claim history drawer |
| `/policies` | Policies & Lasers | Analyst only | Group policy overview, active laser overrides table, add/update laser modal, and inline delete |
| `/uploads` | Upload Claims | Analyst only | Drag-and-drop CSV upload, processing summary stats, upload history table, and expandable rejected-row view showing full unwrapped `key: value` fields |

## REST API Reference (`apps/api/src/app.ts`)

| Method & Path | Auth / Role | Description |
|---|---|---|
| `GET /api/health` | Public | Database connectivity check |
| `POST /api/auth/login` | Public | Authenticates user, sets `httpOnly` JWT cookie, returns `{ user, token }` |
| `POST /api/auth/logout` | Public | Clears auth cookie |
| `GET /api/auth/me` | Authenticated | Returns current user profile & scoped `groupIds` |
| `GET /api/groups` | Authenticated | Lists accessible groups with policy years, member count, and open alert count |
| `GET /api/groups/:groupId/policies` | Authenticated (scoped) | Lists policies for a specific group (`403` for unauthorized broker) |
| `GET /api/groups/:groupId/spend` | Authenticated (scoped) | Member spend rollup for a policy year (`policyId`, `search`, `sort`) |
| `GET /api/groups/:groupId/members/:memberId/claims` | Authenticated (scoped) | Member detail with current claims and full immutable `claim_versions` history |
| `GET /api/alerts` | Authenticated (scoped) | Lists alerts filtered by `status` (`open`/`acknowledged`) and optional `groupId` |
| `POST /api/alerts/:alertId/acknowledge` | Analyst only | Acknowledges an alert with a required note (max 1000 chars) |
| `POST /api/uploads` | Analyst only | Multipart CSV upload (`file`, optional `groupId`), auto-detects layout and ingests atomically |
| `GET /api/uploads` | Analyst only | Upload audit history including row counts and `claim_upload_errors` |
| `GET /api/policies` | Analyst only | Lists all policies and member-level laser overrides across groups |
| `POST /api/lasers` | Analyst only | Creates or updates a member laser deductible (`groupId`, `memberId`, `policyStart`, `specificDeductible`) |
| `DELETE /api/lasers/:laserId` | Analyst only | Removes a laser override |
| `GET /api/claims` | Analyst only | Cross-group current claims explorer (`groupId`, `status`, `adjustedOnly`, `search`; capped at 250 returned rows) |
| `GET /api/members` | Analyst only | Cross-group member directory (`groupId`, `relationship`, `laseredOnly`, `search`) |
| `GET /api/reports/summary` | Analyst only | Aggregated spend, excess (honoring lasers), monthly trend, top 8 diagnoses, and group breakdown (API-only; no UI tab) |

## Core Business & Integrity Guarantees

- **Auth & RBAC:** JWT stored in an `httpOnly`, `SameSite=Lax` cookie (also accepts `Authorization: Bearer` for tests/CLI). Every group, spend, member drill-down, and alert query is filtered server-side. Brokers receive `403` on unauthorized groups, uploads, acknowledgements, and analyst endpoints.
- **Multi-layout claim ingestion:** Auto-detects TPA One (`GA_*.csv`, `MM/DD/YYYY`, quoted commas, `PAID`/`REVERSED`, skips `TRAILER`) and TPA Two (`GB_*.csv`, `#` comment lines, `$` amounts, whitespace trimming, `P`/`V`).
- **Claim versioning & idempotency:** Higher version replaces earlier versions; `REVERSED`/`V` zeroes effective amount; older versions arriving late are logged in `claim_versions` without altering `current_claims`; identical re-uploads are no-ops; conflicting same-version rows are rejected and reported in `claim_upload_errors` (without aborting valid rows in the same file).
- **Concurrent upload safety:** Per-group PostgreSQL `pg_advisory_xact_lock` inside the upload transaction prevents race conditions between simultaneous uploads for the same group.
- **Spend, policy years & lasers:** Matches `service_date` (not `paid_date`) to policy year windows; applies member lasers (`A-0007` `$120,000` override, plus analyst-managed overrides via `/policies`); excludes claims outside policy years from spend totals.
- **Alerts:** Raises `50%`, `75%`, and `100%` alerts at most once per `(group, member, policy, threshold)` via DB unique constraint (`skipDuplicates: true`). Multi-threshold jumps create one alert per threshold; reversals keep existing alerts. Analysts acknowledge alerts with a required note.
- **CI & IaC:** GitHub Actions pipeline (`.github/workflows/ci.yml`) and GCP Terraform (`infra/main.tf`, `infra/variables.tf`).

## Companion documents

- [`DECISIONS.md`](DECISIONS.md) — key design calls and honest shortcut list
- [`AI.md`](AI.md) — AI workflow notes
- [`PRODUCTION.md`](PRODUCTION.md) — scaling to 50 insurers, 5M members, and 100M claim rows/year
- [`STOP_LOSS_RULES.md`](STOP_LOSS_RULES.md) — original business rules
- [`BRIEF.md`](BRIEF.md) — original assignment brief
