# CRMX Product Module Blueprint

This blueprint describes target capabilities. It does not assert that these features are already implemented.

## 1. Platform foundation

### Tenant and organisation
- Tenant provisioning, legal entities, business units, locations, departments, cost centres and reporting hierarchy.
- Effective-dated organisation changes and employee transfers.
- Configurable work week, holiday calendars, time zone, currency and locale.
- Tenant lifecycle: trial, active, suspended, offboarding and deletion/export policy.

### Identity, roles and permissions
- Employee, manager, HR, payroll, recruiter, auditor, tenant admin and platform support roles.
- RBAC with scoped permissions by legal entity, location, department and employee population.
- Delegation, temporary access, separation of duties and periodic access review.
- SSO/OIDC/SAML readiness, MFA, session revocation and SCIM roadmap.

### Employee system of record
- Personal and contact data, employment details, job/position, manager, compensation reference, documents and emergency contacts.
- Effective-dated changes, approval, history and field-level access.
- Bulk import with preview, validation, error report and rollback.
- Employee lifecycle: preboarding, onboarding, transfer, promotion, leave of absence, exit and alumni data retention.

**Acceptance outcome:** an authorised HR operator can create and update an employee, track approvals and history, and prove that an unauthorised user or another tenant cannot read the record.

## 2. Employee and manager experience

- Employee home with tasks, leave balance, attendance, payslips, announcements and support.
- Manager home with pending approvals, team calendar, attendance exceptions and team changes.
- Mobile-responsive experience and later native mobile app if validated.
- Notifications through in-app and email first; SMS/WhatsApp only after consent, provider and privacy review.
- Accessible forms, clear status, saved drafts and useful error messages.
- Delegation and escalation for absent approvers.

**Acceptance outcome:** employees can complete common tasks without HR intervention and see request status and next owner.

## 3. Leave management

- Leave types, accruals, carry-forward, encashment, eligibility, probation rules and negative balance policy.
- Holiday calendars, weekends, half-days, hourly leave and location-specific rules.
- Request, cancellation, approval, delegation, escalation and audit.
- Balance ledger rather than a mutable number only; support corrections and retroactive policy changes.
- Team calendar and staffing conflict visibility.

**Acceptance outcome:** leave balances reconcile to a ledger, policy changes are effective-dated, and approvals are traceable.

## 4. Attendance and workforce management

- Shift templates, rosters, rotating shifts, grace periods, breaks, overtime and night-shift rules.
- Attendance sources: web/mobile, approved devices, imports and APIs.
- Exception queue for missing punches, duplicate punches, location/device anomalies and manual corrections.
- Timesheets, project/shift allocation and approval.
- Overtime eligibility and approval separated from payroll calculation.
- Geolocation only where lawful, proportionate, disclosed and policy-approved; avoid covert tracking.

**Acceptance outcome:** a payroll-period attendance register can be locked, exceptions resolved and changes audited.

## 5. Payroll and compensation

Payroll is high risk. It must not be represented as production-ready until a qualified India payroll specialist validates calculations and test cases.

- Effective-dated compensation structures and revisions.
- Earnings, deductions, reimbursements, arrears, loans/advances and one-time payments.
- Payroll input freeze, pre-payroll validation, maker-checker approvals and variance review.
- India statutory rule engine with effective dates and state-specific configuration, including applicable PF, ESI, professional tax, TDS and related reporting.
- Payslip generation, bank transfer file, accounting journal, reconciliation and correction/reversal.
- Employee tax declarations and proofs with restricted access and retention rules.
- Payroll simulation and parallel-run comparison before cutover.

**Acceptance outcome:** each payroll run is reproducible from versioned inputs and rule versions, has a complete approval trail and reconciles to bank/accounting outputs.

## 6. Recruitment and onboarding

- Manpower requisition, budget and approval.
- Careers page, candidate portal, candidate consent and privacy notices.
- Candidate pipeline, resume parsing with human verification, interview scheduling and structured scorecards.
- Offer approvals, offer documents, background-check integration and preboarding.
- Convert accepted candidate into employee record without duplicate data entry.
- Retention and deletion controls for unsuccessful candidates.

**Acceptance outcome:** a requisition can be approved, candidate stages audited and an accepted offer handed into onboarding.

## 7. Performance and talent

- Review cycles, eligibility, templates, competencies and rating scales.
- Goals/OKRs with alignment, weights, progress evidence and check-ins.
- Continuous feedback, 1:1 notes with privacy boundaries and 360 feedback.
- Calibration with role-based access and documented changes.
- Development plans, skills inventory, learning recommendations and career interests.
- Succession planning only with strict access and governance; avoid opaque automated ranking.
- Compensation/merit planning as a later controlled capability.

**Acceptance outcome:** a review cycle can be configured, completed, calibrated and closed with complete audit history.

## 8. Workflow, helpdesk and knowledge

- Trigger-based workflow builder with forms, approvals, conditions, reminders, escalations and SLAs.
- Versioned workflow definitions; changes apply to new instances unless migration is explicitly approved.
- Retry, idempotency, dead-letter handling and operational visibility.
- HR cases with categories, priority, ownership, SLA, attachments and restricted notes.
- Knowledge articles with owner, review date, audience and version history.
- Employee-facing status and feedback.

**Acceptance outcome:** a workflow can survive retries and outages without duplicate approvals or lost requests.

## 9. Analytics and intelligence

- Certified metric definitions: headcount, joins, exits, attrition, absence, leave utilisation, overtime and payroll variance.
- Filters by permitted legal entity, department, location and time.
- Data freshness indicators, lineage and export audit.
- Workforce planning and scenario analysis after data quality is stable.
- Avoid inferring protected traits or using analytics to make consequential employment decisions without legal review and meaningful human oversight.

**Acceptance outcome:** dashboard totals reconcile to source records and respect the viewer's permissions.

## 10. AI capabilities — staged and governed

Start with low-risk assistance:
1. Policy Q&A grounded only in approved, tenant-specific knowledge with citations and “I don't know” behaviour.
2. Drafting HR announcements, job descriptions and employee communications for human review.
3. Natural-language search over authorised records with access checks before retrieval.
4. Workflow and report assistance with confirmation before execution.

Later evaluate:
- Resume extraction with human validation.
- Skills taxonomy suggestions.
- Aggregate workforce trend explanations.

Do not launch autonomous candidate rejection, performance scoring, promotion, compensation, termination or employee surveillance. Keep model/provider, prompt, retrieval source, access decision and human approval auditable. Provide tenant opt-out, retention controls and a clear data-processing boundary.

## 11. Integrations and extensibility

- Versioned REST APIs, webhooks, API keys/OAuth clients and rate limits.
- Idempotent inbound events, signed webhooks, retry and replay.
- CSV/XLSX import/export with validation and audit.
- Accounting/ERP, identity, attendance hardware, email, calendar and payroll partner integrations.
- Connector health, sync history, error queues and credential rotation.

## 12. Platform administration

- Tenant configuration, feature flags, plan limits, usage and billing metadata.
- Audit search, support access approvals and time-limited break-glass access.
- Data export, retention, deletion and customer offboarding.
- Status page and customer-visible incident communications.
