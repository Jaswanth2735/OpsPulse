# Code0 Baseline vs. Subsequent Test Results — OpsPulse

**Project Developer:** OpsPulse Project Developer (ownership, review, and submission)\
**AI Assistance:** Frigga Code0 (unverified initial baseline); Antigravity (subsequent AI-assisted fixes, tests, and documentation)\
**Evaluation Date:** 2026-12-18\
**Attribution Rule:** **Zero passing test results in this repository can be attributed to Code0.** No successful test execution evidence for Code0's unmodified output was recovered, and subsequent passing suites (`15/15`, `21/21`, `60/60`, and `62/62`) occurred only after P0–P3 defects were repaired and downstream backend/frontend suites were built with Antigravity AI assistance under developer review.

---

## 1. Code0 Unmodified Output — Pre-Edit Audit Probes

Before modifying any files, pre-edit read-only inspections and isolated runtime checks were run directly against Code0's code on disk:

| Target Checked | Audit Check / Method | Observed Result on Code0 Baseline |
| :--- | :--- | :--- |
| **`server/package.json` test runner** | Inspected `"scripts"` and dependencies | `"test"` remained `"echo \"Error: no test specified\" && exit 1"`; `supertest` was absent from `server/package.json` (installed at repository root `package.json`). **No successful execution evidence recovered.** |
| **`User.js` pre-save hook (`mongoose@9.13.6`)** | Executed `User.schema.s.hooks.execPre('save', ...)` | **Failed (`TypeError: next is not a function` at `server/src/models/User.js:49`):** Mongoose 9 async hooks do not pass a `next` callback. Any `user.save()`, `User.create()`, or `seed.js` insert fails. |
| **`User.js` schema indexes** | Inspected `User.schema.indexes()` | **Defect observed:** Duplicate index definitions on `{ email: 1 }` (`unique: true` plus `userSchema.index({ email: 1 })`). |
| **`validation.js` Zod v4 error path (`zod@4.6.7`)** | Invoked `validate(loginSchema)` with invalid email payload | **Failed (`TypeError: Cannot read properties of undefined (reading 'map')` at `server/src/middleware/validation.js:29`):** Accessed `error.errors` instead of Zod v4's `error.issues`. |
| **`app.js` + `validation.js` HTTP invalid login** | Sent Supertest `POST /api/v1/auth/login` with invalid payload | **Failed (HTTP `500` instead of `400`):** Returned `500` with `TypeError` message leaked in response and emitted `WRN_ERL_DEPRECATED_DEFAULT_EXPORT`. |
| **Express 5 `req.query` / `req.params` assignment** | Tested `validate(loginSchema)` and Supertest route handling | Direct call assigned `req.query = undefined` and `req.params = undefined`; under Express 5, `req.query` is getter-only and schema-omitted `params` overwrites `req.params` with `undefined`. |
| **`server/scripts/seed.js`** | Static audit of original 47-line script | Omitted `dotenv`, fell back to hardcoded default passwords and localhost DB, swallowed errors without non-zero exit, never closed Mongoose connection, and used `@oppsulse.com`. **Not executed prior to repair; no successful execution evidence recovered.** |
| **`server/tests/auth.test.js` (original 390-line script)** | Static audit only (**intentionally NOT executed**) | **Not executed because `setupDatabase()` and `teardownDatabase()` called `await User.deleteMany({})` directly against `process.env.MONGO_URI` with no `opspulse_test` guard.** Inspection confirmed broken custom `expect` (missing `.not`, flawed `toContain` and `toHaveProperty`), password double-hashing (`bcrypt.hash` + `User` pre-save hook once fixed), `@oppsulse.com`, and no HTTP `authorize()` RBAC test. |

### Clarification on Potentially Destructive Teardown Code
Code0's `server/tests/auth.test.js` placed unguarded `await User.deleteMany({})` calls in both `setupDatabase()` and `teardownDatabase()` using `process.env.MONGO_URI || 'mongodb://localhost:27017/ops_pulse_test'`. **Because pre-edit auditing occurred before execution, that unguarded teardown script was never run during subsequent sessions**, and there is no evidence it executed prior to Code0 handover (existing database connectivity remained intact).

---

## 2. Post-Repair Auth Verification — Staged Results (Antigravity-Assisted)

### 2.1 Immediately After P0–P3 Repairs (No `TEST_MONGO_URI` Configured Yet)
- **Command:** `npm --prefix server test` (`node --test tests/*.test.js`)
- **Result:** **15 / 15 passed, 0 failed, 6 skipped** (`2735.47 ms` / `2939.18 ms` after adding rate-limit/HS256/Bearer tests)
- **Skipped Reason:** The 6 DB integration tests explicitly skipped (`TEST_MONGO_URI is not configured`) so the primary database would never be touched.
- **Seed CLI Safety Check:** `node server/scripts/seed.js` (with missing `DEMO_*_PASS` vars) loaded `server/.env`, reported the missing variables cleanly, and exited with code **`1`** without hanging.

### 2.2 After `TEST_MONGO_URI` (`opspulse_test`) Was Configured
- **Command:** `npm --prefix server test`
- **Result:** **21 / 21 passed (`15` non-DB + `6` `opspulse_test` integration tests), 0 failed, 0 skipped** (`9432.45 ms`).

---

## 3. Cumulative Current Backend Test Progression (`opspulse_test`)

All suites below were implemented or rewritten with **Antigravity AI assistance** under project developer direction and run sequentially via `npm --prefix server test` (`node --test --test-concurrency=1 tests/*.test.js`):

### Reconciliation: `60 / 60` -> `62 / 62`
Before the `auditLogger.js` ObjectId metadata serialization fix, the sequential backend test suite passed **60 / 60 tests across 12 suites**. Adding **2 regression tests** in `server/tests/auditAndUsers.test.js` (1 non-DB unit test for `sanitizeMetadata` + 1 `opspulse_test` HTTP integration test verifying `GET /api/v1/audit-logs` returns 24-hex string IDs) increased the verified total from **60** to **62**.

### Verified Breakdown of the Latest Full Run (`62 / 62 Passed, 0 Failed, 0 Skipped`, `103651.89 ms`)

| Test File | Suites | Non-DB Tests Passed | `opspulse_test` DB Tests Passed | Total Passed | Authorship |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `server/tests/approvalEscalation.test.js` | 2 (Suites 1–2) | 2 | 3 | **5** | Developer + Antigravity |
| `server/tests/auditAndUsers.test.js` | 2 (Suites 3–4) | 4 *(3 prior + 1 ObjectId regression)* | 4 *(3 prior + 1 ObjectId regression)* | **8** | Developer + Antigravity |
| `server/tests/auth.test.js` | 2 (Suites 5–6) | 16 *(incl. rate-limit exclusion tests)* | 6 | **22** | Rewritten from Code0 baseline (Antigravity-assisted) |
| `server/tests/incidents.test.js` | 2 (Suites 7–8) | 4 | 4 | **8** | Developer + Antigravity |
| `server/tests/remediations.test.js` | 2 (Suites 9–10) | 4 | 6 | **10** | Developer + Antigravity |
| `server/tests/services.test.js` | 2 (Suites 11–12) | 3 | 6 | **9** | Developer + Antigravity |
| **Total** | **12** | **33** | **29** | **62 / 62** | **Developer + Antigravity** |

---

## 4. Frontend Verification Scope Summary (Antigravity-Assisted)

- **Production Build (`client/` `npm run build` -> `tsc -b && vite build`):** Passed with `0` TypeScript/bundle errors across every implemented page (`LandingPage`, `LoginPage`, `DashboardPage`, `ServicesPage`, `IncidentPage`, `EscalationsPage`, `RemediationsPage`, `AuditLogsPage`).
- **Live Browser QA (`Chrome` via Chrome DevTools):** Verified desktop and mobile (`390x844`) responsive rendering, role-based access controls (`admin`, `operator`, `viewer`), CRUD/simulation/remediation/escalation workflows, `/audit-logs` pagination/filtering/redaction, and `LoginPage` `Back to home` navigation.
- **Not Executed in Browser:** Forced fault-injection error UI states (`UpdateEscalationModal` `/api/v1/users` failure banner, empty `/audit-logs` `0`-record UI state) and post-ObjectId-fix browser re-verification (ObjectId fix was verified via `62/62` backend unit + HTTP API integration tests).
