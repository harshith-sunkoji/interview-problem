# AI Usage Notes

## Workflow & setup

- **Stack selection:** Chose a single-language TypeScript monorepo (`Next.js` + `Tailwind` + `Express` + `Prisma` + `PostgreSQL` + `Vitest`/`Supertest` + `GitHub Actions` + `Terraform/GCP`) so types, validation, and tooling stay consistent across layers.
- **Data-first inspection before coding:** Scanned `data/claims/` first to identify exact format differences and real anomalies (`TRAILER` row in `GA`, `#` comment header and padded ` B-0179 ` IDs in `GB`, `A-0999` unknown member, `B-0004` wrong-group member, `'N/A'` amount, `101410` same-version conflict, `12/2025` out-of-policy-year claims, and `GA_2026-04_resend.csv`).
- **Incremental build order:** Schema & migrations → CSV parser & ingestion engine → Express routes & RBAC → Next.js UI → UI polish & analyst tabs (`Claims Explorer`, `Members`, `Policies & Lasers`) → Vitest/Supertest tests → CI/Terraform → Docs.

## Where AI needed correction / careful review

1. **Physical CSV row numbers:** Naive `csv-parse` indexing loses exact file line numbers when files contain leading `#` comment lines (like `GB_*.csv`). Preserved `headerLineIndex + i + 1` so reported error row numbers match what an analyst sees in a text editor or Excel.
2. **Money arithmetic:** Kept all monetary values as PostgreSQL `DECIMAL(14,2)` and `decimal.js` instances through parsing, comparison, and threshold checks rather than JS floating-point `number`s.
3. **Docker & Prisma engine compatibility:** Default `node:alpine` images frequently break Prisma query engines without manual `openssl`/libc setup. Switched both Dockerfiles to `node:22-slim` with `openssl` installed explicitly.
4. **Stale Next.js route types after removing a page:** Deleting `apps/web/src/app/reports/` left stale `.next/types/app/reports/page.ts` until `.next` was cleared before running `typecheck` and `build`.
5. **Truncated raw rows in Upload History:** Replaced `max-w-md truncate` JSON text in `ErrorsTable` with wrapped `key: value` pills so analysts can read every field of a rejected row without clipping.

## What was kept under tight human review

- **Database schema & uniqueness invariants:** Specifically `(group_id, claim_id, version)` and `(group_id, member_id, policy_id, threshold_pct)`.
- **Server-side RBAC boundaries:** Every broker-facing query filters by `user.groupIds` inside Express/Prisma rather than relying on UI hiding, and analyst-only routes (`/api/claims`, `/api/members`, `/api/policies`, `/api/lasers`, `/api/reports/summary`, `/api/uploads`, alert acknowledgement) enforce `requireAnalyst`.
- **Shortcut honesty in `DECISIONS.md`** and production hardening trade-offs in `PRODUCTION.md`.

## Time spent

- Roughly **7–8 hours** total end-to-end (including data inspection, schema & ingestion engine, RBAC API, Next.js UI & analyst views, tests, Docker/CI/Terraform, and documentation; commit history spans ~11:30–18:17 IST on 2026-12-24).
