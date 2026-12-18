# Code0 Issues and Subsequent Corrections — OpsPulse

**Project Developer:** OpsPulse Project Developer (ownership, review, and submission)\
**AI Assistance:** Frigga Code0 (initial authentication baseline); Antigravity (subsequent AI-assisted defect fixes and documentation)

This log maps every defect identified during the pre-edit inspection of Frigga Code0's authentication baseline to the corresponding engineering correction implemented with Antigravity AI assistance under developer review.

---

## 1. Runtime & Compatibility Bugs (Verified in Pre-Edit Inspection)

| ID | Category | Original File & Snapshot Location | Verified Code0 Defect | Antigravity-Assisted Correction |
| :--- | :--- | :--- | :--- | :--- |
| **BUG-01** | Mongoose 9 incompatibility | `server/src/models/User.js` (lines 40–51) | Defined `userSchema.pre('save', async function (next) { ... next(); })`. Under `mongoose@9.13.6`, async middleware does not receive `next`, throwing `TypeError: next is not a function` on line 49 during any `save` or `User.create`. | Removed `next` callback parameter and `next()`/`next(error)` calls; used clean `async function ()` with early `return`. |
| **BUG-02** | Zod v4 API error | `server/src/middleware/validation.js` (lines 28–38) | Read `error.errors.map(...)`. In `zod@4.6.7`, `ZodError` exposes `error.issues` (`error.errors` is `undefined`), converting validation failures into **HTTP 500** (`Cannot read properties of undefined (reading 'map')`). | Updated handler to map `error.issues`. |
| **BUG-03** | Express 5 request mutation | `server/src/middleware/validation.js` (lines 15–25) | Executed `req.query = result.query; req.params = result.params;` without defaulting `req.body`. In `express@5.3.0`, `req.query` is getter-only, and omitting `params` in `loginSchema` set `req.params = undefined`. | Defaulted `body: req.body ?? {}`; reassigned `req.body` and `req.params` only when defined; never assigned `req.query`. |
| **BUG-04** | Seed script lifecycle & domain typo | `server/scripts/seed.js` (lines 1–47) | Omitted `dotenv` loading, fell back to `mongodb://localhost:27017/ops_pulse`, never closed Mongoose connections (hanging CLI execution), swallowed failures without non-zero exit code, and seeded `@oppsulse.com`. | Loaded `server/.env` via `dotenv`, closed Mongoose connections in `finally`, exited `1` on CLI errors, and corrected email domain to `@opspulse.com`. |
| **BUG-05** | Broken test runner & double hashing | `server/tests/auth.test.js` (lines 42–48, 97–135) | Custom `expect` omitted `.not` (throwing at runtime on lines 167, 234, 370, 377), ignored `toHaveProperty` value arg, and required arrays in `toContain` on strings. Also pre-hashed passwords with `bcrypt.hash` before `User.create`, which would double-hash passwords once `User.js` pre-save was fixed. | Replaced custom runner with `node:test`, `node:assert/strict`, and `supertest`, passing plaintext passwords so `User` pre-save hashes once. |

---

## 2. Security Weaknesses

| ID | Original File & Snapshot Location | Security Weakness | Antigravity-Assisted Correction |
| :--- | :--- | :--- | :--- |
| **SEC-01** | `server/src/app.js` (lines 42–53) | **5xx error message leakage in production:** Centralized handler returned `{ error: err.message \|\| 'Internal Server Error' }` even when `NODE_ENV !== 'development'` (only `stack` was gated) and ignored `err.status`. | Redacted `5xx` client error messages to `'Internal Server Error'` whenever `NODE_ENV !== 'development'`; honored `err.statusCode \|\| err.status \|\| 500`. |
| **SEC-02** | `server/src/server.js` (line 11) | **Missing `JWT_SECRET` boot validation:** Checked `MONGO_URI` and `CLIENT_URL` only, allowing startup without `JWT_SECRET`. | Added `JWT_SECRET` (non-empty trimmed string check) to `requiredEnvVars`. |
| **SEC-03** | `server/src/middleware/authMiddleware.js` (lines 24, 42) | **Unpinned JWT verification & unhandled token/ID errors:** `jwt.verify(token, process.env.JWT_SECRET)` lacked `{ algorithms: ['HS256'] }`; error handler ignored `NotBeforeError` and Mongoose `CastError` (leaking 500 on malformed `decoded.userId`). | Pinned `{ algorithms: ['HS256'] }` (and `algorithm: 'HS256'` on `jwt.sign` in `authController.js`), validated `mongoose.Types.ObjectId.isValid(decoded.userId)`, and returned `401` for `NotBeforeError` and `CastError`. |
| **SEC-04** | `server/src/middleware/authMiddleware.js` (line 27) | **Unnecessary password hash loading:** Called `.select('+password')` in `authenticate` on every protected request. | Removed `.select('+password')` from `authenticate`. |
| **SEC-05** | `server/src/middleware/authMiddleware.js` (lines 9–15) | **Strict/brittle Bearer parsing:** Used `authHeader.startsWith('Bearer ')` + `split(' ')[1]`, rejecting lowercase `bearer` and failing on irregular whitespace / extra tokens. | Normalized via `authHeader.trim().split(/\s+/)`, enforcing length `2` and case-insensitive `'bearer'`. |
| **SEC-06** | `server/src/routes/authRoutes.js` & `server/src/app.js` | **Shared global limiter on login:** `POST /api/v1/auth/login` had no dedicated brute-force limit beyond the global `100` req / 15-minute ceiling. | Added `loginLimiter` (`limit: 10` requests per 15-minute window) specifically on `POST /api/v1/auth/login`. |
| **SEC-07** | `server/src/app.js` (lines 4, 13–14, 17–22) | **Deprecated/open middleware config:** Used deprecated default import `require('express-rate-limit')` with `max: 100`, passed undefined `CLIENT_URL` cleanly into `cors` (defaulting open), and omitted JSON body size limit. | Switched to named `{ rateLimit }` import with `limit: 100`, set `cors({ origin: process.env.CLIENT_URL \|\| false })`, and added `express.json({ limit: '100kb' })`. |
| **SEC-08** | `server/scripts/seed.js` (lines 6–10) | **Hardcoded default credentials:** Provided fallback demo passwords directly in source code. | Removed hardcoded fallback passwords and required explicit `DEMO_ADMIN_PASS`, `DEMO_OPERATOR_PASS`, and `DEMO_VIEWER_PASS` env variables. |
| **SEC-09** | `server/src/middleware/validation.js` & `User.js` (line 16) | **Email normalization & length gaps:** `loginSchema` omitted `.trim().toLowerCase()` and password max length; `User.js` regex rejected `+` subaddressing accepted by Zod. | Added `.trim().toLowerCase()` and `password` `max(128)` in `loginSchema`, defensive normalization in `authController.js`, and `+` local-part support in `User.js`. |
| **SEC-10** | `server/tests/auth.test.js` (lines 8, 37–39, 70–72) | **Unguarded destructive test teardown:** `setupDatabase()` and `teardownDatabase()` executed `User.deleteMany({})` on `process.env.MONGO_URI` with no test database verification. *(Not executed during pre-edit audit specifically to avoid risking data loss on the primary database.)* | Restricted integration setup/teardown strictly to `TEST_MONGO_URI` and enforced both parsed URI and active Mongoose connection names equal `opspulse_test` prior to any `deleteMany({})`. |

---

## 3. Incomplete Implementations, Misplaced Dependencies & Hygiene Issues

1. **Observed Completion Reliability Defect:**\
   Code0 previously reported completion when some target files had not actually been created on disk, requiring an explicit audit pass to verify file existence and state before further development.
2. **Misplaced Dependencies (`package.json` at Repository Root):**\
   Code0 installed `supertest@^7.3.2` and `@types/supertest@^7.2.1` in root `package.json` rather than `server/package.json`, while `server/package.json` kept `"test": "echo \"Error: no test specified\" && exit 1"`.
   - *Correction:* Installed `supertest@^7.3.2` into `server/package.json` `devDependencies` and configured `"test": "node --test --test-concurrency=1 tests/*.test.js"`. (Root `package.json` and `package-lock.json` were preserved untouched.)
3. **Duplicate Mongoose Email Index (`server/src/models/User.js`, lines 13 & 37):**\
   Combined `unique: true` on `email` with `userSchema.index({ email: 1 })`, producing duplicate indexes verified via `User.schema.indexes()`.
   - *Correction:* Removed the redundant `userSchema.index({ email: 1 })`.
4. **Unused Imports & Inline Handler (`server/src/controllers/authController.js`, `server/src/routes/authRoutes.js`):**\
   Removed unused `bcrypt` import in `authController.js`, removed unused `authorize` import in `authRoutes.js`, and moved `GET /me` from an inline route closure into `authController.getMe`.
5. **Unexercised HTTP RBAC Claims in Tests (`server/tests/auth.test.js`, lines 278–299):**\
   Tests labeled as role-specific access checks only requested `GET /api/v1/auth/me` (which had no `authorize` middleware).
   - *Correction:* Added end-to-end HTTP integration tests exercising `authenticate + authorize(...)` across `401`/`403`/`200` outcomes, followed by real domain RBAC routes across subsequent modules.

---

## 4. Deferred Auth Enhancements Outside Initial Repair Scope

Per initial remediation boundaries (no registration/password reset/refresh/user-management endpoints during P0–P3), these observations remained intentionally unimplemented in the auth repair pass:
- Self-service registration or password change/reset endpoints.
- Account `isActive` flag, `passwordChangedAt` invalidation, or refresh/revocation tokens. *(Subsequent Antigravity-assisted work added the read-only `GET /api/v1/users` directory for escalation assignment without modifying `User` authentication fields.)*
- Timing-equalizing dummy hash check on unknown email logins.
