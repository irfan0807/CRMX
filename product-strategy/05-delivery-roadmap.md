# CRMX Delivery Roadmap

## Planning assumptions

This roadmap is an indicative sequence for a small team. Calendar ranges are hypotheses; actual delivery depends on the codebase condition, available engineering capacity, customer discovery and compliance validation. A solo founder should reduce parallel work and prioritise one thin vertical slice at a time.

## Phase 0 — Stabilise and decide (Weeks 0–3)

**Goal:** make the codebase safe and reproducible before feature expansion.

Work:
- Rotate exposed database credentials and review Git history, logs and deployment configuration.
- Decide primary database, backend framework and migration strategy.
- Remove misleading Prisma/Mongoose compatibility aliases and align runtime code.
- Align README, environment examples, Compose and service ports with reality.
- Establish CI: install, lint, typecheck, tests, build and migration validation.
- Add tenant-context middleware and baseline cross-tenant tests.
- Remove committed runtime logs and generated build artifacts where appropriate.

Exit gate:
- Fresh checkout starts locally from documented steps.
- CI is green and reproducible.
- No live secrets in active code; rotation/history remediation recorded.
- Architecture decision records approved.

## Phase 1 — Trusted Core HR (Weeks 4–10)

**Goal:** employee and organisation records become the trusted source of truth.

Work:
- Tenant provisioning and legal entity/location structure.
- Employee profile, employment history, manager and department relationships.
- Effective-dated job and organisation changes.
- Role/permission matrix and admin console.
- Employee document categories and access controls.
- Bulk import with preview, validation and error report.
- Audit events and employee self-service foundation.

Exit gate:
- Create, update, transfer and exit employee workflows pass end-to-end tests.
- Tenant isolation tests cover every core endpoint.
- HR can reconcile imported records and export authorised data.

## Phase 2 — Employee workflows and leave (Weeks 11–16)

**Goal:** replace email/spreadsheet HR requests with traceable self-service.

Work:
- Leave policy, accrual and ledger.
- Request, approval, delegation, cancellation and escalation.
- Employee and manager dashboards driven entirely by API.
- Notifications and workflow engine foundations.
- HR helpdesk case intake for common requests.

Exit gate:
- Leave balances reconcile with ledger.
- Workflow retry does not duplicate actions.
- Employee can see request owner and status.
- Metrics are derived from tenant data.

## Phase 3 — Attendance and workforce operations (Weeks 17–24)

**Goal:** support mixed office, field and shift-based work.

Work:
- Shift patterns, rosters, holiday calendars and overtime rules.
- Attendance capture/import and exception queue.
- Manager corrections and approval audit.
- Timesheets and period lock.
- Device integration pilot with one provider if customer demand validates it.

Exit gate:
- Period attendance register reconciles.
- Raw punches and approved summaries are traceable.
- Corrections and overrides are audited.

## Phase 4 — Payroll readiness and controlled pilot (Weeks 25–36)

**Goal:** reliable payroll inputs and a validated India payroll workflow.

Work:
- Effective-dated compensation and payroll inputs.
- India statutory rule catalogue with effective dates and jurisdiction.
- Payroll calculation engine with test fixtures and golden cases.
- Maker-checker, variance analysis, payslips and reconciliation.
- Parallel run against a trusted payroll provider/customer process.
- Independent review by qualified India payroll specialists.

Exit gate:
- No unresolved critical variance in parallel run.
- All statutory calculations independently validated for supported scope.
- Every run reproducible and auditable.
- Customer approves cutover plan.

Do not promise automated statutory payroll for every Indian state until scope and legal updates are validated.

## Phase 5 — Talent and recruitment (Weeks 37–48)

**Goal:** extend the employee lifecycle after core operations are stable.

Work:
- Requisitions, candidate pipeline, interviews, offers and onboarding handoff.
- Review cycles, goals/OKRs, check-ins and 360 feedback.
- Role-based talent profiles and development plans.
- Learning integration before building a full LMS.

Exit gate:
- Recruit-to-onboard data handoff is reliable.
- Review cycle has configurable workflow and audit.
- Access to confidential performance and succession data is verified.

## Phase 6 — Intelligence, integrations and scale (Weeks 49–60+)

**Goal:** improve operational insight and reduce manual work.

Work:
- Certified workforce metrics and analytics.
- Accounting/ERP, identity and attendance integrations.
- API/webhook developer experience.
- AI policy assistant and drafting with citations and human approval.
- SSO, SCIM, advanced audit exports, customer administration and enterprise support.
- Performance, load, disaster-recovery and security assessments.

Exit gate:
- Customer data boundaries and AI retrieval tests pass.
- Integration retry/replay is observable and safe.
- Scale and recovery objectives are demonstrated.

## First 30 days — founder execution checklist

1. Freeze new feature scope for one week.
2. Rotate the exposed database credential and audit history.
3. Reproduce the current build and capture actual failing commands.
4. Write and approve ADR-001 and ADR-002.
5. Fix one end-to-end vertical slice: login → tenant context → employee list/detail → audit.
6. Add two-tenant negative tests.
7. Replace one hard-coded dashboard with a real API-backed summary.
8. Interview five HR leaders and five employees/managers in the target segment.
9. Select one pilot design partner and document their current process and success metrics.
10. Turn only validated work into GitHub issues.

## Capacity guidance for a solo builder

- Work in two-week iterations.
- Keep one primary objective and no more than two active engineering tasks.
- Allocate time across product discovery, engineering, customer feedback and operations.
- Prefer managed infrastructure and hosted AI APIs during validation; avoid running large local models as a production dependency.
- Outsource/pay for specialist review of payroll, privacy and security rather than guessing.

## Release strategy

- Internal alpha: synthetic data only.
- Design-partner pilot: one or two customers, limited modules and explicit support.
- Paid pilot: signed scope, data-processing terms, backup/restore plan and support SLA.
- General availability: security review, tested migration/rollback, support playbooks, pricing and customer onboarding material.
