# CRMX Product Betterment Plan

**Status:** Proposed product and engineering strategy  
**Audience:** Founder, product, engineering, design, security, implementation and early customers  
**Planning horizon:** 12–18 months; estimates are hypotheses to validate, not delivery commitments  
**Market entry:** India-first, with a deliberate path to multi-country support

## Executive direction

CRMX should evolve into a reliable, configurable, AI-assisted Human Capital Management (HCM) platform for mid-market organisations. It should not attempt to copy every Darwinbox capability at once. The winning path is to establish trustworthy Core HR, employee and manager self-service, workflow automation, attendance/leave, and India payroll foundations, then expand into talent, recruitment, analytics and AI.

The product promise:

> One dependable system for the employee lifecycle: accurate people data, simpler HR operations, transparent employee experiences and actionable workforce insight.

The first commercial wedge should be organisations with roughly 200–2,000 employees, especially technology/services, engineering, automotive suppliers and multi-location operations. Validate this segment through discovery interviews before treating it as a fixed ICP.

## Documents in this plan

| Document | Purpose |
|---|---|
| [Product vision](01-product-vision.md) | Positioning, personas, outcomes and principles |
| [Repository audit and gap analysis](02-current-state-and-gaps.md) | Evidence-based current-state findings and priority gaps |
| [Product modules](03-product-module-blueprint.md) | Functional scope and acceptance outcomes |
| [Architecture and security](04-architecture-and-security.md) | Target architecture, data strategy and security controls |
| [Delivery roadmap](05-delivery-roadmap.md) | Sequencing, milestones, dependencies and release gates |
| [Quality and enterprise readiness](06-quality-and-enterprise-readiness.md) | Testing, operations, compliance readiness and support |
| [Go-to-market and business model](07-go-to-market-and-business-model.md) | ICP, packaging, pricing hypotheses and validation |

## Non-negotiable priorities

1. Resolve the MongoDB/Mongoose versus PostgreSQL/Prisma architectural contradiction before adding more business features.
2. Remove exposed credentials from source, rotate any credential that has been committed, and audit Git history and deployment secrets.
3. Enforce tenant boundaries consistently on every read, write, export, background job and file operation.
4. Make the Core HR employee record the trusted source of truth.
5. Make every workflow observable, auditable, permission-aware and recoverable.
6. Replace demo dashboard values and hard-coded people with tenant-scoped API data.
7. Ship in thin, testable releases with pilot customers; do not promise full Darwinbox parity.

## How to use this plan

Treat this as a decision baseline, not as proof that every feature already exists. For each milestone, confirm the actual code, data model, tests and customer workflow. Create implementation issues from the acceptance criteria only after the architecture decision and scope are approved. Record decisions and deviations as ADRs.

## Success definition

CRMX is ready for a controlled paid pilot when a customer can onboard a tenant, configure roles and organisation structure, maintain employee records, execute core employee/manager workflows, manage attendance and leave, and produce auditable reports with no cross-tenant data leakage. Payroll should be enabled only after statutory calculations, reconciliation and independent domain validation pass.
