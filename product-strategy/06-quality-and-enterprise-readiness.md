# CRMX Quality and Enterprise Readiness Checklist

## 1. Engineering quality gates

Every pull request:
- Formatting, lint and typecheck pass.
- Unit tests for business rules.
- Integration tests against the selected real database.
- Migration up/down or forward-recovery validation.
- No new secrets, high-severity dependency vulnerabilities or unreviewed permissions.
- API contract and documentation updated.
- Reviewer verifies tenant scope and audit coverage.

Every release:
- Staging smoke tests and end-to-end critical journeys.
- Backup and restore status checked.
- Migration and rollback/recovery plan reviewed.
- Error budget and key dashboards reviewed.
- Release notes, customer impact and support handover prepared.

## 2. Critical end-to-end journeys

- Tenant setup → legal entity → roles → employee import.
- Employee profile update → approval → effective date → audit history.
- Leave request → manager approval → balance ledger → attendance/payroll impact.
- Attendance capture → exception → correction approval → period lock.
- Payroll inputs → validation → maker-checker → calculation → payslip → reconciliation.
- Candidate requisition → offer → accepted candidate → onboarding → employee record.
- Employee exit → access revocation → asset return → final settlement workflow.
- Data export → authorisation → audit event → secure download expiry.

## 3. Security test matrix

- Cross-tenant list/detail/create/update/delete attempts.
- IDOR on employee, leave, payslip, document, workflow and export IDs.
- Role escalation and delegated approval abuse.
- Session expiry, refresh-token replay and revocation.
- Sensitive field exposure in logs, APIs, CSV exports and error messages.
- Malicious file upload, oversized payload and content-type spoofing.
- Webhook signature validation, replay and duplicate delivery.
- Search and AI retrieval cross-tenant leakage.
- Cache-key and background-job tenant context leakage.

## 4. Data quality and migration

- Required-field and referential-integrity checks.
- Duplicate employee detection with safe merge workflow.
- Import preview and rejected-row report.
- Effective-date validation and historical record preservation.
- Reconciliation report before and after migration.
- Customer sign-off and rollback/restore plan.
- Data retention and deletion process documented.

## 5. Reliability and operations

Define measurable objectives with pilot customers:
- Availability target and maintenance window.
- API latency targets for common workflows.
- RPO/RTO and restore-test frequency.
- Queue delay, retry and dead-letter alert thresholds.
- Error-rate and failed-login alerts.
- Support response and incident communication expectations.

Operational requirements:
- Structured logs with request and tenant correlation IDs, excluding sensitive data.
- Metrics for API, database, queue, workflow and integrations.
- Distributed traces for critical flows.
- On-call and escalation owner, incident severity matrix and post-incident review.
- Customer-visible status and maintenance notices.

## 6. Privacy and compliance readiness

This checklist is operational guidance, not legal advice or a certification. Obtain counsel and qualified security/privacy review for applicable Indian and international obligations.

- Data inventory, purpose, lawful basis/consent where required and retention schedule.
- Privacy notices for employees and candidates.
- Processor/subprocessor inventory and contractual terms.
- Data subject request and correction process.
- Breach response and customer notification workflow.
- Access logging for sensitive employee records.
- Data minimisation, retention and deletion.
- Vendor security review and data residency decision.
- Payroll statutory rules reviewed by qualified specialists and updated with effective dates.

## 7. Enterprise readiness

- SSO and MFA options.
- RBAC and scoped access, access review and separation of duties.
- Tenant-level configuration and feature flags.
- Audit export and retention controls.
- Documented APIs, webhooks, rate limits and integration support.
- Implementation checklist and migration templates.
- Admin training, employee launch communication and support knowledge base.
- SLA, incident process, backup/restore and business continuity.
- Security questionnaire and architecture/data-flow documentation.

## 8. Product analytics and customer outcomes

Measure adoption and outcomes without exposing unnecessary personal data:
- Employee self-service adoption.
- Request completion time and SLA.
- HR tickets per 100 employees.
- Attendance exception resolution time.
- Payroll correction rate.
- Onboarding completion and time-to-productivity.
- Active manager ratio.
- Customer implementation duration and renewal health.

Dashboards must display definitions, date ranges, freshness and permission scope.
