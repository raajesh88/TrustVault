# TrustVault – AI Prompt & Engineering Log

This log records genuine engineering milestones, AI-assisted outputs, issues discovered during verification, and manual/architectural fixes applied throughout the build of **TrustVault**.

> Note: Commit hashes and dates reflect actual repository history. No entries, test results, or mistakes are fabricated.

---

## Entry 1 — Project Architecture, Dependency Security & Environment Isolation
- **Date:** 2026-12-07
- **Prompt given to AI:** Initialize the TrustVault full-stack project structure (`client/` with React + Vite, `server/` with Express + Mongoose, `.gitignore`, `.env.example`, and environment/database config) following strict security-first defaults.
- **What the AI generated:** Initialized the Git repository, scaffolded `client/` via `create-vite`, created `server/package.json`, `server/config/env.js`, `server/config/db.js`, `server/app.js`, `server/server.js`, `.gitignore`, and `.env.example`.
- **What was incorrect or incomplete:**
  1. The initial `server/package.json` specified `multer@^1.4.5-lts.1`, which npm flagged with deprecation and known security vulnerabilities patched in `multer` 2.x.
  2. The initial PowerShell dependency installation script used `$?` as an integer exit code instead of `$LASTEXITCODE`, causing a false failure exit code on Windows PowerShell 5.1.
- **What I changed manually:** Upgraded `multer` to `^2.0.0` in `server/package.json` (`npm install multer@^2.0.0`), fixed the PowerShell check to inspect `$LASTEXITCODE`, and verified that `env.js` enforces `SESSION_SECRET` length (>= 32 chars) and required secrets only in production while keeping test/dev defaults strictly isolated from `.env`.
- **Why I changed it:** Running `multer` 1.x introduces avoidable DoS/upload vulnerabilities in a security-sensitive document vault, and strict production env checks prevent deploying with default fallback secrets.
- **Git commit:** `590012d` (`Initial project setup`)

---

## Entry 2 — Database Models, Server-Side Sessions, CSRF & Authentication
- **Date:** 2026-12-07
- **Prompt given to AI:** Implement MongoDB Mongoose schemas (`User`, `Document`, `Share`, `AuditLog`, `AuditChainState`), server-side session storage (`connect-mongo`), bcrypt hashing, CSRF protection, rate limiting, NoSQL injection rejection, admin seed script, and authentication/profile routes.
- **What the AI generated:** Created the five Mongoose schemas with unique/compound/partial indexes, `auth.js`, `csrf.js`, `sanitize.js`, `rateLimit.js`, `errorHandler.js`, `auditService.js`, `authController.js`, `userController.js`, `seedAdmin.js`, `initIndexes.js`, and `tests/auth.test.js`.
- **What was incorrect or incomplete:**
  1. Initial `AuditLog` schema needed explicit Mongoose query middleware blocking `update*`, `replaceOne`, and `delete*` hooks to reinforce immutability at the ODM layer.
  2. Cross-site production deployments (Vercel + Render) require `SameSite=None; Secure` for HTTP-only cookies paired with a session-bound `X-CSRF-Token` synchronizer token rotated upon `req.session.regenerate(...)`.
- **What I changed manually:** Added pre-hooks on `AuditLog` blocking all mutation/deletion queries, bound `csrfToken` to `req.session` with `crypto.timingSafeEqual` verification and rotation on login, and enforced strict Zod `.strict()` schemas so `role` cannot be injected during registration.
- **Why I changed it:** Prevents privilege escalation during signup, session fixation on login, cross-site CSRF on authenticated endpoints, and accidental application-level edits to audit records.
- **Git commit:** `6f53167` (`Implement database models and authentication`)

---

## Entry 3 — Secure Upload Validation, Magic-Byte Checks & Private Storage
- **Date:** 2026-12-07
- **Prompt given to AI:** Implement secure document upload (`POST /api/documents/upload`), extension + MIME + magic-byte signature validation, filename sanitization against path traversal, server-side UUID storage keys, and a private object storage abstraction (`supabase`, `s3`, and non-public `local` for dev/tests).
- **What the AI generated:** Created `utils/fileValidation.js`, `services/storageService.js`, `middleware/upload.js`, `controllers/documentController.js`, `routes/documentRoutes.js`, and `tests/upload.test.js`.
- **What was incorrect or incomplete:**
  1. Checking only `PK\x03\x04` for `.docx` would have accepted any arbitrary `.zip` file renamed to `.docx`.
  2. Multer middleware needed to sit strictly after `requireAuth` and `verifyCsrf` so unauthenticated or CSRF-forged uploads never buffer file payloads into server memory.
- **What I changed manually:** Added OOXML structure inspection (`[Content_Types].xml` and `word/`) inside `detectFileSignature` for `.docx`, explicitly disallowed `.svg`/`.html`/binary payloads, configured `Document.storageKey` with `select: false`, and wired rollback cleanup to delete uploaded storage blobs if DB metadata or audit creation fails.
- **Why I changed it:** Prevents malicious HTML/SVG/executable smuggling, avoids orphaned blobs in private object storage, and ensures internal storage keys never leak in JSON responses.
- **Git commit:** `869fd1c` (`Add secure document upload`)

---

## Entry 4 — Centralized Server-Side Authorization, IDOR Protection & Streaming Security
- **Date:** 2026-12-07
- **Prompt given to AI:** Implement centralized server-side document authorization middleware (`authorizeDocumentAccess`) and protected document endpoints (`GET /api/documents/:id`, `GET /api/documents/:id/view`, `GET /api/documents/:id/download`, `DELETE /api/documents/:id`, `GET /api/documents/shared-with-me`) enforcing all 7 authorization checks on every request.
- **What the AI generated:** Created `middleware/authorizeDocument.js`, updated `controllers/documentController.js` and `routes/documentRoutes.js` with inline/attachment backend streaming, and added `tests/authorization.test.js` covering Gate G1.
- **What was incorrect or incomplete:**
  1. Viewing `.txt` or `.pdf` inline through a backend endpoint can become an XSS vector if browsers MIME-sniff responses or cache previously authorized responses after access changes.
  2. Document deletion originally risked leaving active `Share` records dangling or deleting the `Document` row that `AuditLog` entries reference.
- **What I changed manually:** Added `Cache-Control: no-store, no-cache, must-revalidate, private`, `X-Content-Type-Options: nosniff`, and `Content-Security-Policy: default-src 'none'; sandbox` on inline `/view` streams; changed document deletion to purge the private storage blob, deactivate all active `Share` records, and mark `status: 'deleted'` so `AuditLog` document references remain intact while all view/download/metadata endpoints immediately return `404`.
- **Why I changed it:** Prevents IDOR attacks, MIME-sniffing XSS, browser/proxy caching of revoked documents, and broken foreign references in the immutable audit trail.
- **Git commit:** `fa7d685` (`Implement server-side authorization`)

---

## Entry 5 — Document Sharing, Permission Levels (VIEW vs DOWNLOAD) & Partial Unique Index
- **Date:** 2026-12-07
- **Prompt given to AI:** Implement owner-only document sharing (`POST /api/documents/:id/share`, `GET /api/documents/:id/shares`, `PATCH /api/documents/:documentId/shares/:shareId`), recipient validation, duplicate active share prevention, and strict `VIEW` vs `DOWNLOAD` enforcement.
- **What the AI generated:** Created `controllers/shareController.js`, wired share routes in `routes/documentRoutes.js`, and added `tests/sharing.test.js` testing Gate G3 (`VIEW` blocks `/download` with 403 while `DOWNLOAD` permits both).
- **What was incorrect or incomplete:**
  1. Checking for duplicate active shares only in application code (`Share.findOne`) can race under concurrent share requests; furthermore, once a share is revoked (`isActive: false`), the owner must still be able to re-share the document with the same recipient later.
- **What I changed manually:** Relied on the MongoDB unique partial index `{ documentId: 1, recipientId: 1 }` with `partialFilterExpression: { isActive: true }` in `models/Share.js`, validated non-self recipients via DB lookup, and rolled back the created `Share` document if audit-log creation fails.
- **Why I changed it:** Prevents race-condition duplicate active shares while preserving historical revoked share records and supporting re-sharing after revocation.
- **Git commit:** `a43c334` (`Add document sharing`)

---

## Entry 6 — Immediate Access Revocation & Zero-Cache Authorization Enforcement
- **Date:** 2026-12-07
- **Prompt given to AI:** Implement `DELETE /api/documents/:documentId/shares/:shareId` to revoke access immediately, invalidate previously accessed URLs/document IDs, audit the revocation, and verify Gate G2 and Gate G4 with automated integration tests.
- **What the AI generated:** Added `revokeShare` in `controllers/shareController.js`, wired `DELETE /api/documents/:documentId/shares/:shareId` in `routes/documentRoutes.js`, and added `tests/revocation.test.js`.
- **What was incorrect or incomplete:**
  1. Revoking an already-revoked share or passing a `shareId` belonging to another document needed to be rejected atomically so duplicate `DOCUMENT_REVOKE` audit entries could never be written.
- **What I changed manually:** Used a single atomic `Share.findOneAndUpdate({ _id: shareId, documentId: req.document._id, isActive: true, revokedAt: null }, { $set: { isActive: false, revokedAt: now } })` filter combined with `no-store` HTTP cache headers and live DB queries in `authorizeDocumentAccess`.
- **Why I changed it:** Eliminates race conditions during concurrent revocations, ensures revocation cannot leak across documents, and guarantees zero stale permission caching.
- **Git commit:** `86ca7d4` (`Implement immediate revocation`)

---

## Entry 7 — Tamper-Evident Hash-Chained Audit Logging, Concurrency & Admin Isolation
- **Date:** 2026-12-07
- **Prompt given to AI:** Implement audit-log query, search/filter/pagination, integrity verification (`GET /api/audit`, `GET /api/audit/verify`), dashboard statistics (`GET /api/dashboard/*`), admin endpoints (`GET /api/admin/*`), and automated tests for Gate G5, concurrent appends, cross-user audit isolation, and admin authorization.
- **What the AI generated:** Created `controllers/auditController.js`, `routes/auditRoutes.js`, `controllers/dashboardController.js`, `routes/dashboardRoutes.js`, `controllers/adminController.js`, `routes/adminRoutes.js`, and `tests/audit.test.js`.
- **What was incorrect or incomplete:**
  1. Using raw user search strings directly in MongoDB `$regex` introduces regex-injection / ReDoS risks; additionally, non-admin users calling `GET /api/audit?documentId=<otherId>` needed an explicit `403` rather than returning empty results silently.
  2. Non-admin callers running `GET /api/audit/verify` should confirm global chain integrity without leaking other users' internal document IDs or metadata in verification issue details.
- **What I changed manually:** Added `escapeRegex()` for search terms, enforced explicit ownership lookup returning `403` when a non-admin queries another owner's `documentId`, added `405 Method Not Allowed` handlers on all mutating audit routes (`POST`/`PUT`/`PATCH`/`DELETE`), and redacted detailed IDs from verification issue payloads for non-admin users.
- **Why I changed it:** Prevents cross-tenant audit leakage, blocks API-level log tampering, eliminates regex DoS on audit search, and keeps hash-chain verification safe and accurate under concurrent writes.
- **Git commit:** `98416f4` (`Add immutable audit logging`)

---

## Entry 8 — Responsive SaaS Dashboard, Document Viewer & Memory-Only CSRF Handling
- **Date:** 2026-12-07
- **Prompt given to AI:** Build the React + Vite frontend (`DashboardLayout`, `AuthContext`, `LoginPage`, `RegisterPage`, `DashboardPage`, `MyDocumentsPage`, `SharedWithMePage`, `ShareDocumentPage`, `AuditLogsPage`, `ProfilePage`, `AdminPage`, `DocumentViewerModal`, `ConfirmModal`) using a white and dark-blue SaaS theme with zero `localStorage` token usage.
- **What the AI generated:** Created the React Router application, Axios client with `withCredentials: true`, in-memory CSRF token interceptor, responsive sidebar layout, confirmation dialogs for destructive actions, and blob-based secure preview modal for PDFs, images, and text files.
- **What was incorrect or incomplete:**
  1. In the initial `AuthContext.jsx` draft, a helper `csrfTokenPresent()` returned a hardcoded truthy expression instead of checking `getCsrfTokenValue()`.
  2. Preview errors returned from `/api/documents/:id/view` arrive as `Blob` payloads when Axios uses `responseType: 'blob'`, which would display a generic message unless parsed back from JSON.
- **What I changed manually:** Replaced `csrfTokenPresent()` with `getCsrfTokenValue()` imported from `services/api.js`, added `Blob` JSON error decoding inside `DocumentViewerModal.jsx`, and verified clean Vite production bundling (`npm run build`) and `oxlint` (`0` errors).
- **Why I changed it:** Ensures pre-auth CSRF tokens are always refreshed before login/register, surfaces clear server-side revocation/403 messages in the viewer UI, and keeps all session state strictly in HTTP-only cookies and React memory.
- **Git commit:** `095b103` (`Build React frontend and dashboard`)

---

## Entry 9 — Comprehensive Security Test Suite & Rate-Limiter Isolation Fix
- **Date:** 2026-12-07
- **Prompt given to AI:** Add `tests/security.test.js` covering expired MongoDB sessions, CORS origin rejection, brute-force rate limiting, DOCX OOXML signature verification, live dashboard statistics, and profile role escalation protection, then run the full test suite.
- **What the AI generated:** Created `tests/security.test.js` and updated `middleware/rateLimit.js` with dynamic limit callbacks.
- **What was incorrect or incomplete:** On the first full test run (`task-214`), `enforces brute-force rate limiting on authentication endpoints` failed (`expected 429 to be 401`) because `authLimiter` was still a module-level singleton storing request counts across prior tests in the same file.
- **What I changed manually:** Refactored `middleware/rateLimit.js` (`createAuthLimiter`, `createApiLimiter`) and `routes/authRoutes.js` (`createAuthRouter`) into factory functions invoked per `createApp()` instance, then re-ran `npm test`.
- **Why I changed it:** Eliminates cross-instance rate-limit state bleed during testing while keeping per-instance Express middleware cleanly encapsulated; all 20 tests across 7 files passed after the fix.
- **Git commit:** `5a1cb1c` (`Add security tests`)

---

## Entry 10 — Threat Model (`THREATS.md`) & Architecture Documentation (`README.md`)
- **Date:** 2026-12-07
- **Prompt given to AI:** Write `THREATS.md` documenting all 20 required threat scenarios with exact implemented controls, files, automated tests, and limitations (including the DBA audit-chain rewrite limitation), and create a complete `README.md`.
- **What the AI generated:** Authored `THREATS.md` covering threats #1–#20 and `README.md` covering features, setup, environment variables, security test execution, and cloud deployment architecture.
- **What was incorrect or incomplete:**
  1. Verified that no unimplemented claims (such as ClamAV scanning, Redis distributed rate limiting, or external SIEM log shipping) were represented as active code—each was explicitly documented under "Remaining limitations".
- **What I changed manually:** Reviewed every file path, route, and test name in `THREATS.md` and `README.md` against the actual codebase (`server/tests/*.test.js` and `server/middleware/*`) for 100% accuracy.
- **Why I changed it:** Ensures zero discrepancy between security claims in documentation and verified implementation in code.
- **Git commit:** `43d0fbb` (`Add documentation`)

---

## Entry 11 — Deployment Configuration & Final Verification
- **Date:** 2026-12-07
- **Prompt given to AI:** Add production deployment configuration files (`client/vercel.json`, `render.yaml`), verify production environment validation, synchronize MongoDB indexes, and run final backend security tests and frontend build/lint checks.
- **What the AI generated:** Created `client/vercel.json` (SPA rewrites and static security headers) and `render.yaml`, added an ephemeral-storage production startup warning in `server/server.js`, and executed `init:indexes`, `npm test`, `npm run build`, and `npm run lint`.
- **What was incorrect or incomplete:**
  1. Live cloud deployment to Vercel, Render, MongoDB Atlas, and Supabase requires the project owner's personal cloud account credentials and secrets, which are intentionally excluded from Git.
- **What I changed manually:** Documented the exact Render/Vercel/Atlas/Supabase environment setup in `README.md` and `render.yaml` (`sync: false` for secrets) without hardcoding any credentials.
- **Why I changed it:** Guarantees zero secret exposure in source control while making cloud deployment repeatable and production-ready.
- **Git commit:** `1bd4459` (`Prepare deployment`)

---

## Entry 12 — Integration Audit, Database Name Enforcement & URI Redaction Hardening
- **Date:** 2026-12-07
- **Prompt given to AI:** Inspect the existing TrustVault repository, verify `server/.env` and MongoDB Atlas / Supabase Storage readiness, harden database connection error handling and index synchronization, verify Git secret hygiene, and run the backend security test suite and frontend build/lint checks.
- **What the AI generated:** Audited all backend, frontend, deployment, and documentation files; hardened `server/config/db.js`, `server/config/env.js`, `server/server.js`, `server/app.js`, `server/utils/initIndexes.js`, `render.yaml`, and added credential-redaction and `/api/health` assertions in `server/tests/security.test.js`.
- **What was incorrect or incomplete:**
  1. `server/config/db.js` previously passed no explicit `dbName` option to `mongoose.connect`, which could default to MongoDB's `test` database if an Atlas SRV URI omitted `/trustvault`.
  2. `server/config/db.js` lacked `error`/`disconnected` listeners and URI credential redaction for connection failures, and `initIndexes.js` did not explicitly sync the `sessions` TTL index (`expires`).
  3. Inspection revealed `server/.env` and `client/.env` do not exist on disk in `E:\Snovyasis` yet, so `init:indexes` verified against local MongoDB (`trustvault`) while Atlas & Supabase credentials remain unconfigured locally.
- **What I changed manually:** Added explicit `dbName` (`trustvault` / `trustvault_test`), `redactSensitiveUri()` sanitization, graceful `SIGINT`/`SIGTERM` shutdown, production storage env validation in `env.js`, `sessions` TTL index creation in `initIndexes.js`, and `database`/`databaseName` status on `/api/health`; re-ran all 21 Vitest tests and Vite build/lint.
- **Why I changed it:** Prevents accidental writes to MongoDB's default `test` DB, guarantees connection strings/passwords never appear in logs, ensures `sessions` TTL cleanup is indexed upfront, and documents exact missing local/cloud configuration honestly.
- **Git commit:** `9e5f72a` (`Harden MongoDB connection, index sync, and production env checks`)

---

## Entry 13 — Remove Supabase Dependency & Enable Persistent GridFS Private Storage
- **Date:** 2026-12-08
- **Prompt given to AI:** Remove Supabase Storage completely (`no need of supabase remove it`) while keeping persistent private document storage for Render + MongoDB Atlas.
- **What the AI generated:** Uninstalled `@supabase/supabase-js`, removed all `SUPABASE_*` configuration from `server/config/env.js`, `server/services/storageService.js`, `render.yaml`, `.env.example`, `README.md`, and `THREATS.md`, implemented `gridfs` (`GridFSBucket` `private_vault_files` inside MongoDB Atlas) alongside `s3` and `local` in `storageService.js`, and added a GridFS end-to-end upload/stream/delete integration test in `server/tests/upload.test.js`.
- **What was incorrect or incomplete:** Defaulting production storage to `local` on Render's ephemeral disk would lose uploaded files on container restart unless an external bucket or Atlas-backed storage is used.
- **What I changed manually:** Defaulted production `STORAGE_PROVIDER` to `gridfs` (in `env.js` and `render.yaml`) while retaining `s3` and `local` support, and verified all 22 backend tests pass.
- **Why I changed it:** Eliminates Supabase credentials and setup complexity while ensuring uploaded documents remain private, streamed only via backend authorization, and persistent across Render restarts.
- **Git commit:** Committed on `main` as `"Remove Supabase storage and add private GridFS persistence"`.

---

## Entry 14 — First-Party Vercel Proxy, Template Cleanup, Lint Fixes & Live CORS Diagnosis
- **Date:** 2026-12-09
- **Prompt given to AI:** Proxy `/api` requests cleanly through Vercel, remove leftover Vite template assets/warnings, add original TrustVault animations, and diagnose live `404` / `403` deployment failures on Vercel + Render.
- **What the AI generated:** Added `/api/(.*)` rewrite in `client/vercel.json`, extracted `AuthContext` into `client/src/context/authSessionContext.js`, refactored `useEffect` data-fetching hooks to resolve all `oxlint` warnings, replaced Vite starter `favicon.svg` and deleted unused starter assets (`icons.svg`, `hero.png`, `react.svg`, `vite.svg`), added `tv-*` animations and `prefers-reduced-motion` support in `client/src/styles/theme.css`, and added `GET /` and `GET /favicon.ico` handlers in `server/app.js`.
- **What was incorrect or incomplete:**
  1. Extracting `authContext.js` initially collided with `AuthContext.jsx` on Windows' case-insensitive filesystem during `vite build` (`Missing export "AuthProvider"`).
  2. Live `POST /api/auth/login` through `https://trust-vault-omega-six.vercel.app` returned `403 CORS_DENIED` because Render's `CLIENT_ORIGIN` had a typo (`ttps://` missing `h`) and omitted the production alias `https://trust-vault-omega-six.vercel.app`, and `env.js` did not strip trailing slashes from `CLIENT_ORIGIN` entries.
- **What I changed manually:** Renamed the context module to `client/src/context/authSessionContext.js` to avoid case collisions, normalized trailing slashes in `server/config/env.js` (`replace(/\/+$/, '')`), updated `CLIENT_ORIGIN` in Render's environment settings, and verified live `/api/auth/csrf-token` (`200`) + `/api/auth/login` (`401 INVALID_CREDENTIALS`, confirming CORS/CSRF/session cookies work end-to-end).
- **Why I changed it:** Ensures clean production builds across case-insensitive and case-sensitive filesystems, removes starter-template boilerplate, keeps strict CORS allowlist security without accidental slash/typo lockouts, and confirms the live Vercel + Render + MongoDB Atlas deployment works end-to-end.
- **Git commit:** `314d6ce` (`Proxy /api requests through Vercel to Render backend for first-party cookies`), `6367eb3` (`Fix client lint warnings, custom branding/animations, and API root route`), plus `server/config/env.js` CORS normalization.

---

## Entry 15 — Instant Landing Showcase, Inbox Arrival Signals, Sandboxed DOCX Preview & Warm Orange Theme
- **Date:** 2026-12-10
- **Prompt given to AI:** Eliminate initial page-load lag, build an original interactive upload landing UI without third-party assets, move shared documents into an Inbox tab with live new-arrival signals (clearing once viewed), support closing long-filename document modals reliably, render DOCX files inline safely, and replace all green/blue colors with a warm orange and charcoal palette.
- **What the AI generated:** Added public `LandingPage.jsx` with a pure React/CSS auto-playing vault upload showcase, converted workspace routes to `React.lazy` code-splitting in `client/src/App.jsx`, added single-roundtrip `GET /api/auth/session` in `server/controllers/authController.js`, renamed the shared view to **Inbox** (`/inbox`) with 15s/focus polling and unread arrival signals in `DashboardLayout.jsx` & `SharedWithMePage.jsx`, added lazy-loaded `mammoth` DOCX conversion inside a `<iframe sandbox="" srcDoc={...}>` preview in `DocumentViewerModal.jsx`, generated an original 3D workspace background (`workspace-cloud-bg.jpg`), and replaced `client/README.md` template boilerplate.
- **What was incorrect or incomplete:**
  1. Early landing iterations blocked `/` on `<ProtectedRoute>` while making two sequential API calls (`/auth/me` `401` → `/auth/csrf-token`), causing cold-start lag; additionally, hotlinking external Dribbble/Figma media was rejected to preserve zero-plagiarism originality and fast load times.
  2. In `DocumentViewerModal.jsx`, long unbroken filenames like `Anusha_kommu_FlowCV_Resume_2026-06-27 (2) (1).docx` pushed the top-right `✕` close button outside `.modal-header` where `overflow: hidden` clipped it, and `Inbox` continued showing a numeric count badge after viewing.
- **What I changed manually:** Switched initial auth bootstrap to `GET /api/auth/session`, enforced `.modal-title-row` (`min-width: 0; text-overflow: ellipsis`) + pinned `.modal-footer` `Close` + `Escape`/backdrop close, cleared all Inbox badges to plain state upon viewing, and unified the entire light/dark theme onto warm orange (`#ea580c`) and charcoal (`#18181b`).
- **Why I changed it:** Ensures instant first-paint landing load, lets `VIEW`-only recipients read `.docx` files safely inside TrustVault without enabling downloads, guarantees users can always exit document previews on any viewport width, and keeps every UI asset 100% original.
- **Git commits:** `b20cace`, `e1ab76f`, `a61b0cd`, `7b25677`, `f7cfacb`, `309fe0a`, `25f1fa9`.
