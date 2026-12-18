# OpsPulse — System Architecture

**Project Ownership & Attribution:** Owned, architected, integrated, and reviewed by the OpsPulse Project Developer, with transparent AI assistance from **Frigga Code0** (initial authentication baseline) and **Antigravity** (subsequent implementation, repairs, verification, and documentation; see [CODE0_EVALUATION.md](./CODE0_EVALUATION.md)).

> **Runtime Disclaimer:** OpsPulse is an educational/development MERN platform and is not hardened for production deployment. All remediation actions execute inside an in-process simulated adapter (`server/src/services/remediationAdapter.js`) that modifies MongoDB state only and never invokes shell commands or external infrastructure APIs.

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
    Browser["Client Browser (Desktop & Mobile)"]
    Vite["React 18 + TypeScript SPA (client/)"]
    Express["Express 5 Application (server/src/app.js)"]
    Security["Security Layer (Helmet, CORS, 100kb JSON, Global & Login RateLimit)"]
    AuthMw["Auth & Validation (authenticate, authorize, Zod validate)"]
    Controllers["Domain Controllers (auth, service, incident, remediation, auditLog, user)"]
    Services["Domain Services (diagnosisEngine, remediationAdapter, auditLogger)"]
    Mongo["MongoDB Atlas / opspulse_test (Mongoose 9 ODM)"]

    Browser --> Vite
    Vite -->|"Axios /api/v1 + Bearer JWT"| Express
    Express --> Security
    Security --> AuthMw
    AuthMw --> Controllers
    Controllers --> Services
    Services --> Mongo
    Controllers -->|"Direct Queries & Updates"| Mongo
```

---

## 2. Frontend Architecture (`client/`)

### 2.1 Application Entry & Routing (`client/src/App.tsx`)
OpsPulse uses React 18, Vite 6, TypeScript 5.8 (`tsc -b`), Tailwind CSS 4, and React Router 7:
- **Public Routes:**
  - `/` -> `LandingPage` (public command-center overview, workflow explanation, and optional `GET /api/v1/health` / workspace preview).
  - `/login` -> `LoginPage` (credential form, password visibility toggle, redirect back guard, and top-left React Router `<Link to="/">` `"Back to home"` control).
- **Protected Operational Routes (wrapped in `ProtectedRoute` + `AppShell`):**
  - `/dashboard` -> `DashboardPage` (KPI summary cards, Recharts service status/incident severity distribution charts derived strictly from live backend payloads, and recent escalated/active lists).
  - `/services` -> `ServicesPage`
  - `/incidents` -> `IncidentPage` (supports `?id=` deep linking)
  - `/escalations` -> `EscalationsPage` (supports `?id=` deep linking)
  - `/remediations` -> `RemediationsPage` (supports `?incident=` and `?id=` deep linking)
  - `/audit-logs` -> `AuditLogsPage`
  - Fallback `*` redirects to `/`.

### 2.2 Authentication Context & API Client
- **Session Context (`client/src/context/AuthContext.tsx`, `useAuth.ts`):**
  - Persists JWT in `localStorage` (`opspulse_auth_token`).
  - On mount (when a token exists), verifies session via `GET /api/v1/auth/me`, clearing invalid `401` tokens and surfacing non-`401` backend outages via `sessionError` + `retrySession`.
  - Registers a centralized `onUnauthorizedCallback` handler on the Axios instance so expired/invalid `401` responses (excluding failed `/auth/login` attempts) clear session state cleanly.
- **HTTP Client (`client/src/lib/api.ts`) & Domain Clients (`client/src/lib/*.ts`):**
  - Uses Axios with `baseURL: import.meta.env.VITE_API_URL || '/api/v1'` (`client/vite.config.ts` proxies `/api` to `http://localhost:5000` in development) and a `15000ms` timeout.
  - Dedicated typed API modules: `servicesApi.ts`, `incidentsApi.ts`, `remediationsApi.ts`, `escalationsApi.ts`, and `auditLogsApi.ts`.
  - Shared `getApiErrorMessage()` unwraps Zod `details` arrays, server `error` strings, and network unavailability messages consistently.

### 2.3 Design System & Shared UI Primitives
Guided by [docs/frontend-design-system.md](./frontend-design-system.md) and `.agents/skills/opspulse-frontend-design/`:
- **Design Tokens (`client/src/styles/tokens.css`, `global.css`):** Dark charcoal/slate surfaces (`#0B0E14` canvas, `#11161F` surface, `#171D29` elevated), `#3B82F6` primary accent, `#60A5FA` focus ring, semantic status tokens, `Inter` UI typography + `JetBrains Mono` (`tabular-nums`) for IDs/timestamps/scores, and `prefers-reduced-motion` overrides.
- **Layout & Navigation (`AppShell.tsx`, `navigation.ts`):** Collapsible `224px` / `56px` desktop rail, native `<dialog>` mobile drawer, top breadcrumb bar, live `GET /api/v1/health` 30-second liveness badge, and user role badge.
- **Reusable Operational Components (`client/src/components/ui/`):** `Button`, `FormField`/`Input`/`Select`/`Textarea`, `StatusBadge`, `OperationalTable` (skeleton loading, error+retry, empty states), `DetailDrawer` (native `<dialog>` slide-over), `ConfirmModal`, `EmptyState`, and `ErrorBanner`/`LoadingState`.

---

## 3. Backend Architecture (`server/`)

### 3.1 Server Boot & Express 5 Middleware Stack (`server/src/server.js`, `app.js`)
1. `server/src/server.js` loads `dotenv`, enforces presence of non-empty `MONGO_URI`, `CLIENT_URL`, and `JWT_SECRET` before connecting to MongoDB via `server/src/config/database.js`, then starts listening (`PORT || 5000`) with `SIGINT`/`SIGTERM` graceful shutdown hooks.
2. `server/src/app.js` applies middleware in strict order:
   - `helmet()` security headers
   - `cors({ origin: process.env.CLIENT_URL || false })`
   - `express.json({ limit: '100kb' })`
   - `healthRoutes` mounted at `/api/v1` **before** global rate limiting so liveness checks do not consume API request quota
   - Global API rate limiter (`express-rate-limit` `rateLimit`: `limit: 100` per 15-minute window, structured JSON `{ error }` 429 message)
   - Domain routers: `/api/v1/auth`, `/api/v1/services`, `/api/v1/incidents`, `/api/v1/remediations`, `/api/v1/audit-logs`, `/api/v1/users`
   - Centralized 404 JSON handler and centralized error handler (`NODE_ENV !== 'development'` redacts `5xx` error messages to `'Internal Server Error'` and omits stack traces)

### 3.2 Authentication, RBAC & Validation Middleware
- **Authentication (`server/src/middleware/authMiddleware.js`):**
  - `authenticate` validates `Authorization: Bearer <token>` case-insensitively with whitespace-safe splitting, verifies signature/expiry pinned strictly to `{ algorithms: ['HS256'] }`, checks `mongoose.Types.ObjectId.isValid(decoded.userId)`, queries `User.findById(decoded.userId)` (without password hash), and attaches `req.user = user.getSafeProfile()`, `req.userId`, and `req.userRole` from the **database**, never trusting role claims from the JWT alone. Handles `JsonWebTokenError`, `TokenExpiredError`, `NotBeforeError`, and `CastError` with HTTP `401`.
  - `loginLimiter` (`server/src/routes/authRoutes.js`) adds a stricter `limit: 10` per 15-minute window on `POST /api/v1/auth/login`.
- **RBAC (`authorize(...allowedRoles)`):**
  - Rejects missing `req.userRole` with `401` and unauthorized roles with `403` (`Forbidden - Insufficient permissions`).
- **Validation (`server/src/middleware/validation.js`):**
  - Uses Zod v4 schemas (`error.issues` mapped to `400 Validation failed` with `details`) validating `body`, `query`, and `params`.
  - Express 5 safe: assigns `req.body` and `req.params` only when defined in the parsed result and **never** overwrites Express 5's getter-only `req.query`.

```mermaid
sequenceDiagram
    participant C as Client SPA
    participant R as Express Router
    participant A as authenticate Middleware
    participant RBAC as authorize Middleware
    participant V as Zod validate Middleware
    participant Ctrl as Controller
    participant DB as MongoDB

    C->>R: Request + Authorization Bearer JWT
    R->>A: Verify header & HS256 JWT
    A->>DB: User.findById(decoded.userId)
    alt Missing / invalid / expired JWT or deleted user
        A-->>C: 401 Unauthorized
    else Valid active DB user
        A->>RBAC: Check req.userRole in allowedRoles
        alt Role not permitted
            RBAC-->>C: 403 Forbidden
        else Role permitted
            RBAC->>V: Parse body / query / params (Zod v4)
            alt Schema error
                V-->>C: 400 Validation failed (details)
            else Valid input
                V->>Ctrl: Execute handler
                Ctrl->>DB: Read / mutate domain models
                DB-->>Ctrl: Persisted documents
                Ctrl-->>C: JSON response (200 / 201)
            end
        end
    end
```

### 3.3 Domain Services
- **`diagnosisEngine.js`:** Pure deterministic rule matching (`doesRuleMatchIncident`), historical success ratio calculation (`calculateRuleConfidence`), multi-rule candidate ranking (confidence score -> rule specificity -> evidence count), and `runControlledExecution`.
- **`remediationAdapter.js`:** In-process `controlledServiceAdapter` supporting `restart_service`, `clear_cache`, `scale_replicas`, `rollback_deployment`, `rotate_credentials`, and `drain_traffic` by validating the target service and setting `Service.status = 'healthy'`, then verifying health post-execution.
- **`auditLogger.js`:** `logActivity()` persists `ActivityLog` entries after running `sanitizeMetadata()` (recursively stripping keys matching `password|token|secret|authorization|jwt|cookie|apikey|api_key` and converting BSON/Mongoose `ObjectId` instances into 24-hex strings).
- **`pagination.js`:** Shared `parsePagination()` and `buildPaginationMeta()` used by `auditLogController.js` and `userController.js`.

---

## 4. Database Architecture (MongoDB & Mongoose 9)

### 4.1 Collections & Entity Relationships

| Model (`server/src/models/`) | Core Fields & Enums | References & Indexes |
| :--- | :--- | :--- |
| **`User.js`** | `name`, `email` (`unique: true`, lowercase, trim), `password` (`select: false`, bcrypt cost 12), `role` (`admin`, `operator`, `viewer`), timestamps | Self-contained (`USER_ROLES` exported) |
| **`Service.js`** | `name` (`unique: true`), `description`, `environment` (`development`, `staging`, `production`), `status` (`healthy`, `degraded`, `down`, `unknown`), `criticality` (`low`, `medium`, `high`, `critical`), timestamps | `createdBy` -> `User` |
| **`Incident.js`** | `title`, `description`, `severity` (`low`, `medium`, `high`, `critical`), `status` (`open`, `investigating`, `resolved`, `escalated`), `source` (`simulation`, `monitoring`), `detectedAt`, `resolvedAt`, `escalationReason`, `escalatedAt`, `escalationNotes`, timestamps | `service` -> `Service` (indexed); `escalatedBy` -> `User`; `assignedTo` -> `User` (indexed) |
| **`RemediationRule.js`** | `name` (`unique: true`), `description`, `matchingSeverity[]`, `matchingCharacteristics` (`titleKeywords`, `sources`, `environments`, `serviceStatuses`, `serviceCriticalities`), `actionType`, `riskLevel` (`safe`, `risky`), `enabled` (indexed), `confidenceThreshold`, `minEvidenceCount`, timestamps | Referenced by `RemediationExecution` |
| **`RemediationExecution.js`** | `actionType`, `riskLevel`, `status` (`pending_approval`, `running`, `succeeded`, `failed`, `rejected`, indexed), `confidenceScore`, `evidenceCount`, `approvedAt`, `rejectedAt`, `rejectionReason`, `startedAt`, `completedAt`, `verificationResult`, `errorSummary`, timestamps | `incident` -> `Incident`; `service` -> `Service`; `rule` -> `RemediationRule`; `approvedBy`, `rejectedBy`, `triggeredBy` -> `User` |
| **`ActivityLog.js`** | `action` (`remediation_approved`, `remediation_rejected`, `remediation_executed`, `incident_escalated`, `escalation_assigned`, indexed), `targetType` (`RemediationExecution`, `Incident`), `summary`, `metadata` (`Mixed`, sanitized), timestamps | `actor` -> `User` (indexed); `targetId` -> ObjectId (indexed) |

### 4.2 Database Safety Isolation for Tests
Integration test suites (`server/tests/*.test.js`) connect exclusively via `TEST_MONGO_URI`, parse the URI database name, verify `mongoose.connection.name === 'opspulse_test'` and `mongoose.connection.db.databaseName === 'opspulse_test'`, and skip destructive setup/teardown cleanly if `TEST_MONGO_URI` is missing or targets any other database name.

---

## 5. Core Operational Workflow (10 Stages)

1. **Service Registration:** `admin` or `operator` creates a `Service` (`POST /api/v1/services`), storing `createdBy = req.userId`.
2. **Incident Simulation / Detection:** `admin` or `operator` triggers `POST /api/v1/incidents/simulate` (`severity`, optional `title`, `description`, `targetStatus`). `incidentController.js` uses a MongoDB transaction when supported by the deployment, automatically falling back to conditional service update + compensating rollback if transactions are unsupported (e.g., standalone instances), validating that a `down` service is not simulated as `degraded`.
3. **Diagnosis Request:** `admin` or `operator` invokes `POST /api/v1/incidents/:id/diagnose` on an `open` incident with no active (`pending_approval` / `running`) execution.
4. **Deterministic Rule Matching & Confidence Calculation:** `evaluateRulesForIncident` scans `enabled: true` `RemediationRule`s, evaluates severity and characteristics (`doesRuleMatchIncident`), counts historical `succeeded` vs. `failed` executions (`calculateRuleConfidence`), and enforces `evidenceCount >= minEvidenceCount` and `confidenceScore >= confidenceThreshold`. Eligible matches sort by confidence score, specificity, and evidence count.
5. **Risk Policy Classification:** If no rule matches or thresholds fail, diagnosis moves to **Step 9 (Escalation)**. Otherwise, a `RemediationExecution` is created (`triggeredBy: req.userId`). If `riskLevel === 'risky'` (or `autoExecute === false`), it pauses in `pending_approval` and sets incident status to `investigating`—confidence score never overrides `riskLevel`.
6. **Automatic Safe Execution (or Manual Safe Retry):** If `riskLevel === 'safe'` and `autoExecute` is enabled (or later via `POST /api/v1/remediations/:id/execute` for an eligible `pending_approval` / `failed` safe execution), `runControlledExecution` sets execution status to `running`, incident status to `investigating`, and invokes `controlledServiceAdapter.executeAction`.
7. **Two-Person Human Approval / Rejection (`approve` / `reject`):** `admin` or `operator` reviews `pending_approval` items via `POST /api/v1/remediations/:id/approve` or `POST /api/v1/remediations/:id/reject` (mandatory 1–500 char `reason`). Backend blocks self-approval/self-rejection (`triggeredBy === req.userId` -> `403`) and revalidates rule enabled status, thresholds, and non-resolved incident state before running `approve`. Rejected executions set `status: 'rejected'` and escalate `investigating` incidents (`Remediation rejected: <reason>`).
8. **Post-Action Health Verification:** `controlledServiceAdapter.verifyServiceHealth` checks whether the service status is `healthy` (`previousServiceStatus` -> `observedServiceStatus`). Verified executions transition to `succeeded` and resolve the incident (`resolvedAt` set).
9. **Escalation & Responder Triage:** Unmatched, under-threshold, rejected, failed-execution, or manually transitioned (`PATCH /status`) incidents enter `escalated` and appear on `/escalations` (`GET /api/v1/incidents/escalated`). `admin`/`operator` users load directory options from `GET /api/v1/users` and update `assignedTo`, `escalationReason`, and `escalationNotes` via `PATCH /api/v1/incidents/:id/escalation`.
10. **Audit Logging:** Controllers and `diagnosisEngine` invoke `logActivity()` for approvals, rejections, executions, escalations, and assignments, sanitizing metadata on write and again in `GET /api/v1/audit-logs` on read.

```mermaid
flowchart TD
    Sim["1. Incident Open (POST /incidents/simulate)"] --> Diag["2. Diagnose (POST /incidents/:id/diagnose)"]
    Diag --> Match{"3. Enabled Rule Matches & Meets Evidence + Confidence?"}
    Match -->|"No"| Esc["Escalate Incident (status: escalated)"]
    Match -->|"Yes"| Risk{"4. Rule riskLevel == 'safe' & autoExecute?"}
    Risk -->|"Risky or !autoExecute"| Pending["Pending Approval (incident: investigating)"]
    Pending --> Review{"5. Peer Review (reviewer != triggeredBy)"}
    Review -->|"Reject + Reason"| Rejected["Status: rejected -> Escalate Incident"]
    Review -->|"Approve"| Exec["6. Controlled Service Adapter Execution"]
    Risk -->|"Safe & autoExecute"| Exec
    Exec --> Verify{"7. verifyServiceHealth == 'healthy'?"}
    Verify -->|"Yes"| Resolved["Execution: succeeded, Incident: resolved"]
    Verify -->|"No / Error"| Failed["Execution: failed -> Escalate Incident"]
    Esc --> Triage["8. Escalation Queue (/escalations) Assign & Notes"]
    Rejected --> Triage
    Failed --> Triage
    Resolved --> Audit["9. Sanitized ActivityLog (/audit-logs)"]
    Triage --> Audit
```

---

## 6. Architectural Boundaries & Honest Limitations

- **Simulated Adapter Boundary:** `controlledServiceAdapter` validates enum actions and mutates MongoDB `Service.status`; real recovery telemetry, rollbacks, and health checks would require concrete external adapters.
- **Static Rules Collection:** Diagnosis reads `RemediationRule`, but no REST API or UI currently manages rules.
- **Rate Limiter Storage:** Uses `express-rate-limit`'s default in-memory store (resets on process restart; not shared across multiple Node workers/processes).
- **Transaction Fallback Behavior:** When MongoDB does not support transactions, simulation falls back to conditional update + compensating rollback (`runSimulationWithCompensatingRollback`), which narrows concurrency races cleanly for single-node development setups but relies on compensating cleanup if process failure occurs mid-flight.
- **Frontend/Backend Build Separation:** `client/` and `server/` maintain separate `package.json` manifests; root `package.json` holds only leftover `supertest` dev dependencies from early Code0 setup.

*(See [PROJECT_OVERVIEW.md](./PROJECT_OVERVIEW.md) for requirement status and [CODE0_EVALUATION.md](./CODE0_EVALUATION.md) for authentication origin history.)*
