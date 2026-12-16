# CRMX Target Architecture and Security Plan

## 1. Architecture decision principles

The repository currently mixes Express/Mongoose/MongoDB implementation with Prisma/PostgreSQL schema and documentation describing NestJS. Resolve this before new feature development.

### Recommended pragmatic direction

- Keep the currently working Express API if that minimises disruption; organise it as a modular monolith with explicit modules and service/repository boundaries. Do not migrate to NestJS just for naming consistency.
- Prefer PostgreSQL as the primary transactional database for employee, organisation, workflow, leave, attendance and payroll data, with Prisma migrations/client if that is the approved team choice.
- If the team elects to keep MongoDB, remove all Prisma-shaped runtime calls and schema ambiguity, then document how relational integrity, reporting, transactions and migrations are handled.
- There must be one authoritative persistence layer for core HR data. Do not dual-write MongoDB and PostgreSQL without a separately designed migration/event strategy.
- Use Redis for cache, distributed locks and rate limiting only where required; never treat cache as the source of truth.
- Add a durable job queue for notifications, imports, reports and integration sync. Use idempotency keys and retry policies.

## 2. Logical components

1. **Web application:** Next.js/TypeScript; responsive employee, manager and admin experiences.
2. **API modular monolith:** authentication, tenants, organisation, employees, leave, attendance, payroll, talent, workflow, documents, analytics, integrations and audit modules.
3. **Primary database:** one selected relational/document store, with versioned migrations and tenant-aware constraints.
4. **Cache/queue:** Redis plus a durable queue abstraction for asynchronous work.
5. **Object storage:** private buckets, tenant-scoped paths, encryption and signed short-lived URLs.
6. **AI service:** isolated service only when needed; tenant-aware retrieval, policy enforcement and auditable model calls.
7. **Observability:** structured logs, metrics, traces, error reporting and alerting.

Start as a modular monolith. Extract a service only when scaling, deployment isolation, team ownership or reliability evidence justifies it.

## 3. Data design requirements

- Tenant ID required on all tenant-owned records.
- Use stable internal IDs; avoid employee email or phone as primary keys.
- Model legal entity, location, department, position and manager relationships separately.
- Use effective-dated records for compensation, job, manager and policy changes.
- Store leave balances as a ledger of grants, usage and adjustments.
- Keep attendance raw punches separate from approved attendance summaries.
- Store payroll runs as immutable snapshots with rule version, input snapshot, calculation output and approval metadata.
- Record actor, tenant, timestamp, request/correlation ID and reason for sensitive changes.
- Define retention, archival, deletion and export policies per data category.

## 4. Tenant isolation

- Derive tenant context from validated identity/session claims and server-side membership; never trust a client-supplied tenant ID alone.
- Centralise tenant scoping in repository/service boundaries.
- Add tenant-aware unique constraints and foreign-key relationships.
- Scope search indexes, cache keys, object storage paths, exports, reports, webhooks and background jobs.
- Prevent IDOR by checking object ownership and permission on every request.
- Consider PostgreSQL row-level security as defence in depth if PostgreSQL is selected.
- Add automated negative tests that create Tenant A and Tenant B and attempt every operation across boundaries.

## 5. Identity and access security

- Short-lived access tokens; rotate refresh tokens and support session revocation.
- Password hashing with a modern adaptive algorithm; never log credentials or tokens.
- MFA for privileged roles; SSO for enterprise tier.
- RBAC plus scoped attributes (legal entity, location, department, employee population).
- Separation of duties for payroll, compensation, termination and privileged support.
- Periodic access recertification and alerting for privileged role changes.
- Time-limited, customer-approved support access with complete audit.

## 6. Sensitive data protection

- Classify fields: public, internal, confidential and highly restricted.
- Encrypt transport and storage; use managed key management and rotation.
- Field-level encryption/tokenisation for bank details, government identifiers and other high-risk fields where applicable.
- Mask sensitive values in UI, logs, exports and support tooling.
- Restrict documents by category, employee relationship and role; scan uploads for malware.
- Signed URLs must be short-lived and authorised before issue.
- Define data residency, backup, restore and deletion requirements with customers and counsel.

## 7. API and application security

- Schema validation at every input boundary; output DTOs must not leak internal fields.
- Rate limiting, request size limits, CORS allowlist, secure headers and CSRF protection where cookie auth is used.
- Parameterised queries and safe file handling.
- Idempotency for payroll run, import, payment and webhook operations.
- Explicit state transitions; do not allow arbitrary status updates.
- Audit log for privileged and employee-impacting changes.
- Threat model tenant isolation, auth/session, document access, payroll and integrations.
- Dependency, secret, SAST and container scanning in CI.

## 8. AI-specific security and governance

- Enforce user permission before retrieval, not after model response.
- Separate tenant indexes and verify tenant filters server-side.
- Treat retrieved documents as untrusted data; defend against prompt injection.
- Do not send highly sensitive employee fields to external models by default.
- Configure provider retention/training terms and tenant opt-out.
- Record model/version, prompt template version, retrieval references and human approval where appropriate.
- Test hallucination, data leakage, cross-tenant retrieval and unsafe action execution.

## 9. DevOps and environments

- Separate local, test, staging and production configuration.
- Use secret manager/environment injection; no credentials in repository or image layers.
- Compose should start exactly the selected database, cache, queue and services with health checks.
- Pin dependencies and use lockfiles; build reproducibly.
- CI gates: formatting, lint, typecheck, unit tests, integration tests, migrations, dependency scan, secret scan and build.
- CD: staging deployment, smoke tests, approval gate, production rollout, rollback plan.
- Backups with restore drills; define RPO/RTO with pilot customers.
- Infrastructure as code and least-privilege cloud roles.

## 10. Architecture decision records required

- ADR-001: primary database and migration strategy.
- ADR-002: Express modular monolith versus NestJS migration.
- ADR-003: authentication/session and SSO strategy.
- ADR-004: tenant isolation model.
- ADR-005: job queue and event delivery semantics.
- ADR-006: object storage and sensitive document controls.
- ADR-007: AI provider, data boundary and retention.
