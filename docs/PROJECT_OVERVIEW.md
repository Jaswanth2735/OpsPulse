# OpsPulse — Project Overview

**Project Ownership & Attribution:** Owned, architected, integrated, reviewed, and submitted by the OpsPulse Project Developer. Built with transparent AI assistance: **Frigga Code0** generated the initial authentication baseline (subsequently repaired), and **Antigravity** assisted with downstream feature implementation, debugging, testing, and documentation (see [CODE0_EVALUATION.md](./CODE0_EVALUATION.md)).

## 1. Background and Motivation

Modern DevOps teams manage interdependent microservices across development, staging, and production environments. When a failure occurs—such as cache saturation, connection-pool exhaustion, or a faulty release—operators routinely switch between health dashboards, incident trackers, runbook documentation, approval chats, and audit logs. Manual context switching increases Mean Time to Resolve (MTTR), while unguarded automation scripts introduce the risk of executing destructive changes (such as traffic drains or rollbacks) without evidence or peer review.

OpsPulse was built to consolidate service health tracking, failure simulation, deterministic incident diagnosis, risk-gated remediation, escalation triage, and sanitized activity auditing into one cohesive MERN application.

---

## 2. Problem Definition

1. **Fragmented Operational Workflow:** Service status, incident records, runbooks, approvals, and audit trails are commonly scattered across disconnected tools.
2. **Unsafe Auto-Remediation Risk:** Fully autonomous scripts that act solely on an alert trigger—ignoring service criticality, rule evidence history, or action blast radius—can worsen production outages.
3. **Lack of Separation of Duties:** Operational platforms often fail to enforce peer review (`requester !== reviewer`) for risky recovery actions.
4. **Opaque Diagnosis & Missing Accountability:** Without deterministic criteria, post-action health checks, and sanitized activity logging, responders cannot trace *why* an action ran, *who* authorized it, or whether service health actually recovered.

---

## 3. Proposed Solution

OpsPulse implements a **policy-controlled closed-loop remediation platform**:

1. Register services with environment, health status, and criticality metadata.
2. Record or simulate failures against existing services while updating affected service health atomically (transactions or compensating rollback).
3. Evaluate open incidents against deterministic `RemediationRule` criteria (`matchingSeverity` + optional keywords, source, environment, service status, and criticality).
4. Compute rule confidence directly from persisted historical execution outcomes and compare against `minEvidenceCount` and `confidenceThreshold`.
5. Enforce immutable **risk classification** (`safe` vs. `risky`)—historical confidence can **never** override risk policy.
6. Auto-execute eligible `safe` remediations through a controlled adapter, hold `risky` actions for two-person peer approval, verify post-action service health, and escalate unknown, ineligible, rejected, or failed incidents.
7. Persist sanitized `ActivityLog` audit records across approvals, rejections, executions, escalations, and assignments.

![OpsPulse Incident Diagnosis & Linked Execution](./assets/screenshots/incident-details.png)

---

## 4. Why Controlled Remediation and Human Approval Matter

In operational systems, speed without guardrails creates systemic risk:
- **Deterministic Boundaries Prevent Guessing:** Only rules that explicitly satisfy severity and configured service/incident attributes qualify. If an incident fails to match or lacks enough historical runs (`evidenceCount < minEvidenceCount`), OpsPulse escalates instead of guessing.
- **Risk Classification Protects High-Impact Actions:** Actions categorized as `safe` (for example, `clear_cache`) may execute automatically when thresholds pass, whereas `risky` actions (for example, `rollback_deployment`, `drain_traffic`, `rotate_credentials`) always pause in `pending_approval`.
- **Two-Person Peer Review Prevents Self-Authorization:** Even `admin` and `operator` users cannot approve or reject a remediation execution they themselves triggered (`triggeredBy === req.userId` is rejected with HTTP `403`).
- **Post-Action Verification Closes the Loop:** Recovery is only marked `succeeded` and the incident `resolved` if post-execution health verification observes the target service status as `healthy`; failures transition to `failed` and escalate automatically.

![OpsPulse Risky Remediation Peer Approval Gate](./assets/screenshots/remediation-approval.png)

---

## 5. Deterministic Rule-Based Diagnosis vs. Machine Learning

**OpsPulse does NOT use machine learning, neural networks, LLMs, or predictive AI models.**

| Dimension | OpsPulse Implementation (`diagnosisEngine.js`) | Machine-Learning-Based Systems |
| :--- | :--- | :--- |
| **Pattern Matching** | Deterministic rule evaluation (`doesRuleMatchIncident`) checking severity membership and exact case-insensitive substrings / enum arrays (`titleKeywords`, `sources`, `environments`, `serviceStatuses`, `serviceCriticalities`). | Probabilistic feature vectors, embeddings, or statistical classifiers. |
| **Confidence Scoring** | Exact historical ratio calculated at runtime: `succeededCount / (succeededCount + failedCount)` queried from `RemediationExecution`, rounded to 4 decimal places (`0` when no history exists). | Learned model weights or Bayesian posterior probability. |
| **Policy Enforcement** | Explicit integer thresholds (`minEvidenceCount`, `confidenceThreshold`) and hard `riskLevel` gates (`safe` vs. `risky`). | Learned reward functions or dynamic thresholding. |
| **Traceability** | Every evaluated rule returns explicit boolean checks (`meetsMinEvidence`, `meetsConfidence`, `eligible`) and a deterministic `reason`. | Requires external explainability approximations (SHAP/LIME). |

---

## 6. Primary Objectives

1. Provide a structured registry of monitored services with role-guarded mutations.
2. Enable safe, repeatable incident simulation paired with state-consistent service degradation.
3. Implement deterministic incident diagnosis with historical success-rate evidence scoring.
4. Enforce risk policies, non-self two-person approvals, mandatory-reason rejections, and post-action health checks via an in-process simulated adapter.
5. Support escalation queuing, user directory lookup (`admin`/`operator`), responder assignment, and triage notes.
6. Maintain a paginated, secret-sanitized audit trail readable by all authenticated roles.
7. Deliver an enterprise operational frontend aligned with OpsPulse design tokens and WCAG 2.1 AA semantics.

---

## 7. Target Users & Real-World Use Cases

### Target Users
- **Administrator (`admin`):** Platform governance, service catalog administration (including deletion), incident triage, risky remediation peer review, escalation assignment, and audit inspection.
- **Operator (`operator`):** Day-to-day on-call responder managing services (create/update), simulating test incidents, triggering diagnosis, executing eligible safe remediations, peer-reviewing colleagues' pending remediations, and managing escalations.
- **Viewer (`viewer`):** Read-only stakeholder (auditor, observer, engineering lead) inspecting dashboards, services, incidents, escalations, remediation records, and sanitized audit logs without mutation authority.

### Real-World Use Cases
- **Safe Game-Day Simulation:** Operators simulate degraded production services on `/incidents` without touching real clusters to rehearse triage and verify rule behavior.
- **Automated Safe Recovery:** Known recurring low-risk failures (e.g., cache saturation matching an enabled `safe` rule with sufficient past successes) recover automatically and resolve incidents upon verified `healthy` state.
- **Change-Window Governance:** A `risky` rollback proposed by an on-call operator pauses as `pending_approval`; a peer reviewer approves or rejects it with a documented reason, closing the loop cleanly.
- **Escalation Handoff & Directory Assignment:** Responders inspect affected services, transition lifecycle states, and assign escalated incidents to team members loaded from `/api/v1/users`.

![OpsPulse Sign-In View](./assets/screenshots/login-page.png)

![OpsPulse Service Detail Drawer](./assets/screenshots/service-details.png)

![OpsPulse Escalation Assignment Modal](./assets/screenshots/escalation-assignment.png)

---

## 8. Functional & Non-Functional Requirements

### Functional Requirements Summary
- Authenticate users cleanly and verify active MongoDB user roles on every protected API request.
- Manage service records with duplicate-name protection and role enforcement (`admin`/`operator` write, `admin` delete, all read).
- Simulate failures and manage incident lifecycle states (`open -> investigating | escalated | resolved`, `investigating -> escalated | resolved`, `escalated -> investigating | resolved`, terminal `resolved`).
- Evaluate open incidents against `RemediationRule`s, record `RemediationExecution` outcomes, verify post-action health, and support `approve`, `reject` (with mandatory `reason`), and safe-only `execute`.
- Query escalated incidents (`/api/v1/incidents/escalated`), update assignment/notes (`/api/v1/incidents/:id/escalation`), list safe directory users (`/api/v1/users`), and paginate sanitized audit logs (`/api/v1/audit-logs`).

### Non-Functional Requirements Observed in Implementation
- **Security:** Helmet HTTP security headers, explicit `CLIENT_URL` CORS origin handling, JSON payload limit (`100kb`), `HS256` JWT algorithm pinning, bcrypt cost `12`, dual rate limiters (`100`/15 min API global excluding `/api/v1/health`, `10`/15 min login), production `5xx` error redaction, and secret-key metadata stripping.
- **Data Integrity:** MongoDB transactions with safe compensating rollback fallback on incident simulation; strict Zod v4 request validation compatible with Express 5.
- **Accessibility & UX:** Native `<dialog>` modals/drawers, semantic HTML tables and `<search>` landmarks, keyboard focus indicators, reduced-motion CSS support, and `390px` mobile responsiveness.
- **Non-Goals / Unverified Properties:** Performance benchmarks, horizontal scaling guarantees, high-availability SLAs, and compliance certifications are **not** claimed or measured.

---

## 9. Project Scope, Exclusions & Implementation Status

### Explicit Exclusions (Not Built in Current Scope)
- **No Live Infrastructure Drivers:** Remediation actions run exclusively inside `controlledServiceAdapter` against MongoDB records; no OS shell commands, Kubernetes API calls, or cloud SDK calls occur.
- **No ML/AI Prediction:** Diagnosis is purely rule- and ratio-based.
- **No Self-Service Auth Workflows:** No public sign-up, password reset, refresh token rotation, or user deactivation flags exist.
- **No Remediation Rule Management UI/API:** `RemediationRule` documents exist in MongoDB schema only and have no HTTP CRUD routes yet.

### Capability Status Matrix

| Capability | Status | Details |
| :--- | :--- | :--- |
| Health check (`GET /api/v1/health`) & Atlas connection | **Implemented / Tested** | Excluded from global rate limiter; tested continuously. |
| Authentication, JWT (`HS256`), RBAC & Seed CLI | **Implemented / Tested** | `22/22` tests in `server/tests/auth.test.js` + live browser login/session QA. |
| Service Management CRUD (`/services`) | **Implemented / Tested** | `9/9` backend tests + browser CRUD & RBAC verification. |
| Incident Simulation & Lifecycle (`/incidents`) | **Implemented / Tested** | `8/8` backend tests + browser simulation, transition & drawer QA. |
| Deterministic Diagnosis & Controlled Remediation (`/remediations`) | **Implemented / Partially Tested** | `10/10` backend tests passing; browser QA verified safe retry, risky peer approval, rejection & self-lock with QA fixtures, whereas live `diagnose` auto-execution with pre-seeded rules and stale-state `403`/`409` browser banners remain untested in Chrome. |
| Approvals, Escalations & User Directory (`/escalations`, `/users`) | **Implemented / Tested** | `5/5` escalation/approval backend tests + `/escalations` & `/users` browser QA across Admin, Operator, Viewer (`403`), and mobile. |
| Audit Log API & UI (`/audit-logs`) + ObjectId Serialization Fix | **Implemented / Tested** | `8/8` backend tests passing; live Chrome QA verified paginated logs, filters, and clean 24-hex ObjectId serialization in metadata. |
| Error/Empty UI Fault Injections in Browser | **Implemented / Untested** | Error+Retry in `UpdateEscalationModal` and `0`-row `/audit-logs` UI state verified via TypeScript compile & review only. |
| Remediation Rule CRUD API & UI | **Planned** | Schema (`RemediationRule.js`) exists; management routes and UI pending. |
| External Telemetry Ingestion & Infrastructure Drivers | **Planned** | Future extension beyond simulated `controlledServiceAdapter`. |

---

## 10. Future Scope

1. Build `GET`/`POST`/`PATCH` routes and UI for `RemediationRule` administration.
2. Add account lifecycle endpoints (`register`, `password` update, `isActive`, `passwordChangedAt`, token revocation).
3. Replace or supplement `controlledServiceAdapter` with pluggable sandboxed/real infrastructure drivers.
4. Add webhook/metric collectors for live `source: 'monitoring'` incident ingestion and Redis-backed distributed rate limiting.

*(See [ARCHITECTURE.md](./ARCHITECTURE.md) for detailed component diagrams and data flows, and [CODE0_EVALUATION.md](./CODE0_EVALUATION.md) for early Code0 assessment records.)*
