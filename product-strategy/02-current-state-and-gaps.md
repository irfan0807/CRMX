# CRMX Current-State Review and Gap Analysis

## 1. Scope and confidence

This is a targeted repository review based on the inspected source files and project documentation. It is not a complete code audit, security penetration test, build verification or legal compliance assessment. Findings must be revalidated against the latest branch before implementation.

## 2. Critical technical findings

### P0 — Database architecture is contradictory

The repository documentation describes PostgreSQL/Prisma and a NestJS backend, while inspected API source uses Express and Mongoose/MongoDB. The database package contains a Prisma schema but its runtime exports Mongoose models. An alias named `prisma` points to the Mongoose model map, while employee routes use Prisma-style methods such as `findFirst`, `where`, `include` and `create({ data })`. Mongoose does not implement those Prisma APIs. The pagination helper also expects Mongoose models while some callers pass Prisma-shaped filters.

**Impact:** runtime failures, unreliable data access, inconsistent migrations and inability to reason confidently about production behaviour.

**Action:** choose one persistence strategy and one backend framework, document the decision, migrate all repositories consistently, remove misleading aliases, and make CI run typecheck, migrations and integration tests against the selected database.

**Decision recommendation:** do not migrate frameworks merely to match the README. Retain Express if it is the working implementation and refactor into clear modules; choose NestJS only if the team deliberately accepts the migration cost. For the database, select PostgreSQL + Prisma if relational integrity, reporting and transactional HR/payroll workflows are the intended long-term foundation. If choosing MongoDB, remove Prisma runtime assumptions and design relational constraints deliberately. Do not run both as competing sources of truth.

### P0 — Credential exposure

A database connection string containing embedded credentials was found in inspected source. Treat the credential as compromised.

**Immediate actions:** rotate/revoke it; remove secrets from tracked files; use environment/secret-manager injection; scan the full Git history and logs; invalidate any derived credentials; add secret scanning to CI; ensure sample files contain placeholders only. Removing a secret from the latest file does not erase it from Git history.

### P0 — Tenant isolation needs systematic enforcement

Some leave self-service queries appeared to filter by employee ID without an explicit tenant ID. Even if employee IDs are intended to be globally unique, tenant scoping must not depend on that assumption.

**Action:** establish a mandatory tenant context at authentication; apply tenant predicates in repositories/services; enforce tenant-aware unique constraints; scope object storage and exports; test cross-tenant access on every resource and role. If PostgreSQL is selected, assess row-level security as defence in depth.

### P1 — Documentation and runtime architecture disagree

README describes NestJS, while the API entry point is Express. Documentation must reflect the actual code and selected target architecture.

### P1 — Docker and service configuration mismatch

Inspected Compose configuration appears to start MongoDB while application configuration and other services reference PostgreSQL. AI service dependencies and environment configuration also need alignment.

**Action:** provide one reproducible local environment, health checks, named volumes, non-default local secrets, clear ports and startup dependencies. Production must not use development credentials or disabled security defaults.

### P1 — Dashboard values are hard-coded

Payroll and performance screens contain static summary figures and sample names. Some underlying lists are API-backed, but the summary cards and dropdown examples are not consistently driven by tenant data.

**Action:** remove demo values from production paths; use typed API responses, loading/empty/error states, permission-aware fields and tenant-scoped aggregates. Seed demo data only in explicit demo environments.

### P1 — Build and runtime evidence requires cleanup

Tracked build logs show TypeScript/Prisma errors and runtime logs show Prisma-related invocation failures. These logs may be stale and do not independently prove the current HEAD fails. Re-run a clean build and integration suite from a fresh checkout; remove generated logs from version control and add appropriate ignore rules.

## 3. Product capability gap matrix

| Capability | Current evidence / gap | Priority |
|---|---|---|
| Tenant and identity | Tenant/auth routes exist; isolation and architecture need verification | P0 |
| Core HR | Employee, department and tenant routes exist; lifecycle depth unclear | P0 |
| Roles and permissions | Auth middleware and permissions exist; central policy and tests needed | P0 |
| Leave | Routes and UI exist; tenant scoping and policy edge cases need work | P0 |
| Attendance | Route exists; shift, device, exception and correction workflows need validation | P1 |
| Payroll | Route and screen exist; static UI values; statutory engine and reconciliation unverified | P1 |
| Documents | Route exists; encryption, retention, access and audit need verification | P1 |
| Workflow engine | Route exists; visual builder, versioning, retries and SLAs unverified | P1 |
| Audit | Route exists; immutable event coverage and retention unverified | P0 |
| Performance | Reviews/goals UI exists; hard-coded summary/candidate data; full talent lifecycle missing | P2 |
| Recruitment/ATS | No complete ATS capability established by inspected routes | P2 |
| Learning | Full LMS/LXP not established | P3 |
| Engagement/helpdesk | Announcements exist; surveys, case management and knowledge workflows need design | P3 |
| Analytics | Analytics route exists; semantic metrics, export governance and data quality need validation | P2 |
| Integrations | Integrations route exists; connector lifecycle and webhook reliability need validation | P2 |
| Mobile experience | Native mobile application not established in reviewed scope | P2 |

A route or screen is not proof of a production-ready module. Validate workflows end to end.

## 4. Recommended remediation order

1. Rotate exposed credentials and scan history.
2. Approve database and backend architecture decision (ADR).
3. Make clean install, build, typecheck and tests pass.
4. Implement tenant context and cross-tenant security tests.
5. Stabilise employee, organisation and employment-history data model.
6. Make leave, attendance and employee self-service reliable.
7. Replace static dashboard data with API-driven metrics.
8. Implement workflow and audit foundations.
9. Build payroll only with domain expertise and verified statutory rules.
10. Expand into recruitment, performance, learning and AI after core data quality is proven.

## 5. Definition of done for remediation

- No committed secrets or live credentials in current files; history remediation and rotation documented.
- One documented source of truth for persistence and migrations.
- Reproducible local setup from a clean checkout.
- Typecheck, lint, unit, integration and migration checks run in CI.
- Cross-tenant tests cover list, detail, create, update, delete, export, attachments and background jobs.
- All dashboard metrics originate from authorised APIs.
- Logs contain correlation IDs and never expose tokens, passwords, bank details or sensitive identifiers.
