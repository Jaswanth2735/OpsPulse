# OpsPulse — Intelligent DevOps Monitoring & Adaptive Self-Healing Platform

OpsPulse is a full-stack MERN operational command center designed to monitor registered services, ingest or simulate incidents, diagnose known failure patterns deterministically against rule policies, execute safe recovery actions in a controlled sandboxed adapter, enforce peer human approval for risky actions, verify post-action service health, escalate unsupported failures, and record a sanitized audit trail.

> **Simulation & Status Notice:** OpsPulse is an active development build and is **not production-ready**. Remediation execution runs against a controlled in-process service adapter (`server/src/services/remediationAdapter.js`) that updates MongoDB service state in memory/DB and **never executes shell commands or mutates live production infrastructure**.

---

## Problem Statement

Operational teams frequently contend with fragmented tooling where service catalogs, incident alerts, manual runbooks, approval gates, and audit records sit in disconnected tools. Naive auto-remediation scripts can compound outages if run without historical evidence thresholds, risk classification, or two-person review on high-blast-radius changes.

## Proposed Solution

OpsPulse unifies observability, deterministic triage, controlled remediation, escalation handoff, and sanitized activity auditing behind strict backend role-based access control (RBAC):

- **Deterministic Rule Diagnosis:** Matches open incidents against enabled rules (`matchingSeverity` + optional keywords, incident source, environment, service status, and criticality) and computes historical confidence (`succeededCount / (succeededCount + failedCount)`) alongside minimum evidence counts.
- **Policy-Enforced Risk Separation:** `safe` eligible actions can execute immediately; `risky` actions always remain `pending_approval` regardless of historical confidence and require non-self peer approval (`triggeredBy !== reviewer`).
- **Closed-Loop Verification & Escalation:** Every execution verifies post-action service status (`healthy`), resolves recovered incidents, and automatically escalates failed, unknown, or below-threshold incidents for human triage.
- **Sanitized Audit Trail:** Records key remediation and escalation lifecycle events in `ActivityLog` while stripping sensitive keys (`password`, `token`, `secret`, `authorization`, `jwt`, `cookie`, `apikey`, `api_key`) and serializing BSON `ObjectId` metadata values as hexadecimal strings.

---

## Key Features

- **JWT Authentication & RBAC Middleware:** Stateless `HS256` JWT verification paired with server-side MongoDB role re-lookup (`admin`, `operator`, `viewer`), login brute-force throttling (`10` req / 15 min), and production `5xx` error redaction.
- **Service Inventory Management (`/services`):** Full CRUD for monitored services (`development`, `staging`, `production`), status (`healthy`, `degraded`, `down`, `unknown`), and criticality (`low`, `medium`, `high`, `critical`).
- **Incident Tracking & Safe Failure Simulation (`/incidents`):** Filterable incident queue (`open`, `investigating`, `escalated`, `resolved`), simulated failure injection (`POST /api/v1/incidents/simulate`) using MongoDB transactions or compensating rollback, and lifecycle status transitions.
- **Diagnosis & Controlled Remediation (`/remediations`):** Deterministic rule evaluation (`POST /api/v1/incidents/:id/diagnose`), safe execution retries (`POST /api/v1/remediations/:id/execute`), peer approval (`approve`), mandatory-reason rejection (`reject`), and two-person self-review blocking.
- **Escalation Triage Queue (`/escalations`):** Dedicated view (`GET /api/v1/incidents/escalated`) with assignment via `/api/v1/users`, triage notes (`PATCH /api/v1/incidents/:id/escalation`), unassignment, and bidirectional cross-links with incidents and remediations.
- **Paginated Sanitized Audit Log (`/audit-logs`):** Chronological activity log (`GET /api/v1/audit-logs`) with action, target type, actor, and ISO date-range filters plus detail drawer inspection.
- **Dark Operational Command UI (`client/`):** Enterprise dark charcoal/slate UI (`#0B0E14` / `#11161F` / `#3B82F6`), `LandingPage`, `DashboardPage` telemetry KPIs & charts, native `<dialog>` modals, and slide-over detail drawers.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend (`client/`)** | React `18.3`, TypeScript `5.8`, Vite `6`, Tailwind CSS `4`, React Router `7`, Axios, Lucide React, Recharts `3` |
| **Backend (`server/`)** | Node.js (CommonJS), Express `5.3`, Mongoose `9.13`, Zod `4.6`, `jsonwebtoken` (`HS256`), `bcryptjs`, Helmet `9`, CORS, `express-rate-limit` `8` |
| **Database** | MongoDB Atlas (runtime & isolated `opspulse_test` integration database) |
| **Testing** | Node.js native test runner (`node:test`), `node:assert/strict`, Supertest `7.3`, Chrome DevTools MCP (browser QA) |

---

## High-Level Architecture

```mermaid
flowchart TB
    User["User Browser (Admin / Operator / Viewer)"]
    Client["React 18 + TypeScript SPA (client/)"]
    Api["Express 5 REST API (/api/v1, server/)"]
    Mw["Security & Auth Middleware (Helmet, CORS, RateLimit, JWT HS256, RBAC, Zod)"]
    Engine["Domain Services (diagnosisEngine, remediationAdapter, auditLogger)"]
    Db["MongoDB Atlas (Users, Services, Incidents, Rules, Executions, ActivityLogs)"]

    User --> Client
    Client -->|"Axios + Bearer JWT"| Api
    Api --> Mw
    Mw --> Engine
    Engine --> Db
    Api -->|"Direct CRUD / Queries"| Db
```

*(For component details, sequence flows, and database schema relationships, see [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md).)*

---

## Application Modules & Routes

| Module | Frontend Route | Primary Backend Endpoints | Purpose |
| :--- | :--- | :--- | :--- |
| Public Landing | `/` | `GET /api/v1/health` *(optional live preview fetch)* | Public platform overview & workflow showcase |
| Authentication | `/login` | `POST /api/v1/auth/login`, `GET /api/v1/auth/me` | Sign in, session restore, sign out |
| Overview Dashboard | `/dashboard` | `GET /api/v1/services`, `/incidents`, `/incidents/escalated`, `/remediations` | Operational KPIs, status charts, active incident drawer |
| Services | `/services` | `GET`, `POST`, `PATCH`, `DELETE /api/v1/services` | Service registration, environment & health tracking |
| Incidents | `/incidents` | `GET`, `POST /simulate`, `PATCH /:id/status`, `POST /:id/diagnose` | Failure simulation, lifecycle transitions, rule diagnosis |
| Escalations | `/escalations` | `GET /api/v1/incidents/escalated`, `PATCH /api/v1/incidents/:id/escalation`, `GET /api/v1/users` | Responder assignment, escalation notes, triage |
| Remediations | `/remediations` | `GET`, `POST /:id/execute`, `POST /:id/approve`, `POST /:id/reject` | Safe execution, two-person approval/rejection, verification |
| Audit Log | `/audit-logs` | `GET /api/v1/audit-logs` | Filterable, paginated sanitized audit history |

---

## Screenshots

Captured from a live local browser session running against an isolated MongoDB Atlas demonstration database (`opspulse_demo`):

### Public Landing & Overview Dashboard
![OpsPulse Landing Page](./docs/assets/screenshots/landing-page.png)

![OpsPulse Overview Dashboard](./docs/assets/screenshots/dashboard.png)

### Service Registry, Incidents & Controlled Remediations
![OpsPulse Service Registry](./docs/assets/screenshots/services.png)

![OpsPulse Incident Management](./docs/assets/screenshots/incidents.png)

![OpsPulse Remediation & Approvals](./docs/assets/screenshots/remediations.png)

### Escalation Queue, Audit Log & Mobile Responsive View
![OpsPulse Escalation Queue](./docs/assets/screenshots/escalations.png)

![OpsPulse Audit Log](./docs/assets/screenshots/audit-logs.png)

![OpsPulse Mobile Dashboard (390x844)](./docs/assets/screenshots/mobile-dashboard.png)

*(Detail inspection drawers, approval modals, login screen, and responder directory dialogs are documented in [docs/PROJECT_OVERVIEW.md](./docs/PROJECT_OVERVIEW.md).)*

---

## User Roles & Permissions (Backend Enforced)

| Capability | `admin` | `operator` | `viewer` |
| :--- | :---: | :---: | :---: |
| Health (`GET /api/v1/health`) & Own Profile (`GET /api/v1/auth/me`) | Yes | Yes | Yes |
| Read Services, Incidents, Escalations, Remediations, Audit Logs | Yes | Yes | Yes |
| Create & Update Services | Yes | Yes | No (`403`) |
| Delete Services | Yes | No (`403`) | No (`403`) |
| Simulate Incidents, Transition Incident Status, Diagnose | Yes | Yes | No (`403`) |
| Execute Safe Remediations & Approve/Reject Pending Remediations | Yes *(non-self)* | Yes *(non-self)* | No (`403`) |
| Update Escalations & Access User Directory (`GET /api/v1/users`) | Yes | Yes | No (`403`) |

---

## Setup & Running Locally

### Prerequisites
- Node.js (v20+ or v22+ recommended for native `node --test`) and `npm`
- A MongoDB Atlas cluster or MongoDB URI (`MONGO_URI`), plus a separate **`opspulse_test`** database URI (`TEST_MONGO_URI`) for integration tests

### 1. Environment Configuration
Copy `server/.env.example` to `server/.env` and set your local values (never commit `server/.env` or secrets):

```sh
cp server/.env.example server/.env
```

Required environment keys documented in `server/.env.example`:
- `PORT` (defaults to `5000`)
- `NODE_ENV` (`development` or `production`)
- `MONGO_URI` (application MongoDB URI)
- `TEST_MONGO_URI` (must target database name `opspulse_test`)
- `JWT_SECRET` (required non-empty signing secret for `HS256`)
- `JWT_EXPIRES_IN` (e.g., `1d`)
- `CLIENT_URL` (frontend origin for CORS, e.g., `http://localhost:5173`)
- `DEMO_ADMIN_PASS`, `DEMO_OPERATOR_PASS`, `DEMO_VIEWER_PASS` (used only by `server/scripts/seed.js`)

Optional frontend override (`client/`):
- `VITE_API_URL` (defaults to `/api/v1`, proxied by `client/vite.config.ts` to `http://localhost:5000`)

### 2. Install Dependencies

```sh
npm --prefix server install
npm --prefix client install
```

### 3. Seed Demo Users (Optional Local Initialization)
Creates idempotent `admin@opspulse.com`, `operator@opspulse.com`, and `viewer@opspulse.com` accounts using the `DEMO_*_PASS` environment variables without overwriting existing passwords:

```sh
node server/scripts/seed.js
```

### 4. Start Backend & Frontend Servers

**Backend (`server/`):**
```sh
npm --prefix server run dev      # Watch mode with nodemon
npm --prefix server start        # Standard Node startup
```

**Frontend (`client/`):**
```sh
npm --prefix client run dev      # Vite dev server at http://localhost:5173
npm --prefix client run build    # TypeScript check (tsc -b) + production bundle
```

---

## Testing

### Backend Test Suite
Tests use `node:test`, `node:assert/strict`, and Supertest (`npm --prefix server test` runs `node --test --test-concurrency=1 tests/*.test.js`). Destructive DB suites connect **only** to `TEST_MONGO_URI` and abort unless both parsed URI and active connection database names equal `opspulse_test`.

```sh
npm --prefix server test
```

Latest verified backend run (`62/62` tests passed across `12/12` suites, `0` failed, `0` skipped — see [docs/CODE0_TEST_RESULTS.md](./docs/CODE0_TEST_RESULTS.md)).

### Frontend Typecheck & Production Build

```sh
npm --prefix client run typecheck
npm --prefix client run build
```

---

## Demo Operational Workflow

1. Sign in at `/login` as **Operator** (seeded via `server/scripts/seed.js`).
2. Register a service on `/services` (e.g., `environment: production`, `status: healthy`).
3. Simulate a failure on `/incidents` (`Simulate Failure`); confirm a persisted incident is created and service health degrades/drops.
4. Click **Diagnose Incident** (`POST /api/v1/incidents/:id/diagnose`):
   - **No eligible rule matched:** Incident escalates automatically to `/escalations` (`status: escalated`).
   - **Matched `safe` rule meeting thresholds:** Executes immediately via the simulated adapter, verifies service health as `healthy`, and resolves the incident.
   - **Matched `risky` rule:** Queues on `/remediations` as `pending_approval` (self-approval by Operator is blocked).
5. Sign in as **Admin** on `/remediations` to review and **Approve & Execute** (or **Reject** with mandatory reason) the Operator-triggered execution.
6. Triage any escalated items on `/escalations` (assign responder from `/api/v1/users`, record operator notes, transition status).
7. Inspect sanitized lifecycle history (`remediation_approved`, `remediation_rejected`, `remediation_executed`, `incident_escalated`, `escalation_assigned`) on `/audit-logs`.

---

## Project Structure

```text
opspulse/
├── .agents/skills/opspulse-frontend-design/   # Design-system tokens & UI guardrails
├── client/                                    # React 18 + Vite + TypeScript SPA
│   ├── src/
│   │   ├── components/                        # Auth, layout, domain drawers/modals, shared UI
│   │   ├── context/                           # AuthContext & useAuth hook
│   │   ├── lib/                               # Typed Axios clients & domain helpers
│   │   ├── pages/                             # Route pages (Landing, Login, Dashboard, Modules)
│   │   ├── styles/                            # tokens.css & global.css
│   │   └── types/                             # Shared TypeScript API contracts
│   └── package.json
├── docs/                                      # Project, architecture, design & Code0 audit docs
│   ├── ARCHITECTURE.md
│   ├── PROJECT_OVERVIEW.md
│   ├── frontend-design-system.md
│   └── CODE0_*.md
├── server/                                    # Express 5 + Mongoose 9 REST API
│   ├── scripts/seed.js                        # Idempotent demo user seeder
│   ├── src/
│   │   ├── config/database.js                 # MongoDB connection setup
│   │   ├── controllers/                       # Auth, Service, Incident, Remediation, AuditLog, User
│   │   ├── middleware/                        # authenticate/authorize & Zod v4 validation
│   │   ├── models/                            # User, Service, Incident, Rule, Execution, ActivityLog
│   │   ├── routes/                            # /api/v1 route modules
│   │   ├── services/                          # diagnosisEngine, remediationAdapter, auditLogger
│   │   └── utils/pagination.js                # Pagination query/metadata helpers
│   └── tests/                                 # node:test + Supertest integration & unit suites
└── README.md
```

---

## Implementation Status Summary

| Area | Status | Notes |
| :--- | :--- | :--- |
| Health check & MongoDB connectivity | **Implemented / Tested** | Excluded from global rate limiter; `200 OK` verified. |
| Auth, JWT (`HS256`), RBAC & Seed CLI | **Implemented / Tested** | Initial Code0 draft repaired (`P0`–`P3`); `22/22` tests passing (`auth.test.js`). |
| Service Management API & UI | **Implemented / Tested** | `9/9` backend tests + browser CRUD & RBAC QA verified. |
| Incident Management & Failure Simulation | **Implemented / Tested** | `8/8` backend tests + browser QA verified. |
| Diagnosis & Controlled Remediation | **Implemented / Partially Tested (UI) / Tested (API)** | `10/10` backend tests + QA-seeded UI execute/approve/reject/self-lock verified; live `diagnose` auto-execution with native DB rules depends on pre-existing rules (`0` rules in empty DB). |
| Approvals, Escalations & Activity Logging | **Implemented / Tested** | `5/5` backend tests + full `/escalations` & cross-link browser QA verified. |
| Audit Log & User Directory Read APIs | **Implemented / Tested** | `8/8` backend tests passing; live Chrome QA verified `/audit-logs` (including clean 24-hex ObjectId serialization in metadata), `/users` directory dropdown, and Viewer `403` restriction. |
| Remediation Rule Management UI / API | **Planned** | Rules exist in Mongoose (`RemediationRule.js`) and must currently be inserted directly in MongoDB. |
| Real Infrastructure Execution Adapters | **Planned** | Currently uses simulated DB-only `controlledServiceAdapter`. |

---

## Known Limitations and Verification Notes

### Known Limitations
- **Simulated Execution Only:** `remediationAdapter.js` updates MongoDB service statuses without interacting with Docker, Kubernetes, SSH, or cloud APIs.
- **No Remediation Rule CRUD API/UI:** `RemediationRule` documents are read during diagnosis, but no HTTP endpoints or UI screens exist yet to create or edit rules dynamically.
- **In-Memory Rate Limiting:** `express-rate-limit` stores counters in memory (`limit: 100` global, `limit: 10` on login) and assumes single-instance deployment without `trust proxy` configured.
- **Session Lifecycle Gaps:** No self-registration, password reset, `isActive` user deactivation, or JWT revocation/refresh-token endpoint is currently implemented.

### Verification Notes (Rate-Limit Investigation)

**Confirmed Findings:**
- **Global Limit Exhaustion (`429`):** During continuous multi-role browser QA against Vite dev mode, the Viewer `/escalations` reload triggered `429 Too Many Requests` on `GET /api/v1/auth/me` because cumulative non-health API requests exhausted the configured `100`-request / `15`-minute global rate limiter in `server/src/app.js` (followed by two manual **Retry** clicks producing two additional `429`s).
- **Development `<StrictMode>` Amplification:** React 18 `<StrictMode>` (`client/src/main.tsx`) intentionally double-invokes mount `useEffect` hooks in development (`npm run dev`), firing duplicate mount requests (such as `2x` `/api/v1/auth/me` on full reload) and cutting the effective 15-minute dev QA page budget roughly in half.
- **No Client Retry Loop:** The Axios client (`client/src/lib/api.ts`) only invokes its `401` unauthorized callback and never automatically retries `429` responses.
- **Health Exemption Preserved:** `GET /api/v1/health` is mounted ahead of the global limiter and returns no `ratelimit-*` headers, confirming dashboard liveness polling does not consume API quota.
- **RBAC Enforcement Verified:** On a fresh rate-limit window against `opspulse_demo`, Viewer authentication (`GET /api/v1/auth/me`) and read endpoints (`/incidents/escalated`, `/services`) returned `200`, while protected write/directory endpoints (`PATCH /api/v1/incidents/:id/escalation`, `GET /api/v1/users`) returned `403`.
- **No Security Weakening:** This was a development QA rate-limit exhaustion scenario rather than an authentication or RBAC defect. Neither the global `100`-request limiter nor the `10`-request login limiter was disabled or raised, so this behavior remains unchanged by design.

**Recommendations for QA Verification:**
- Run `npm --prefix client run build` and `npm --prefix client run preview` (production preview) for multi-role browser verification so `<StrictMode>` does not double-fire mount requests.
- Rely on SPA navigation rather than repeated hard reloads between steps, and restart an isolated local test/demo backend between full role suites when running back-to-back passes within 15 minutes.

### Future Enhancements
- Authenticated `POST/PATCH /api/v1/remediation-rules` management endpoints and rule-builder UI.
- Real infrastructure adapters (Kubernetes, webhooks, container orchestrators) behind pluggable driver interfaces.
- Telemetry ingestion webhooks / polling collectors for live non-simulated incident detection.
- Account deactivation (`isActive`), refresh token rotation, and centralized Redis-backed rate limiting.

---

## Related Documentation
- [Project Overview](./docs/PROJECT_OVERVIEW.md)
- [System Architecture](./docs/ARCHITECTURE.md)
- [Frontend Design System](./docs/frontend-design-system.md)
- [Code0 Implementation Evaluation](./docs/CODE0_EVALUATION.md)
