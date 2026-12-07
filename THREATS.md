# TrustVault — Threat Model & Security Controls (`THREATS.md`)

This document details the 20 security threats evaluated for **TrustVault**, along with the implemented backend controls, exact source files, automated verification tests, and honest remaining limitations.

---

## 1. IDOR (Insecure Direct Object Reference) — Changing Document IDs
- **Threat description:** An authenticated user substitutes another user's `documentId` or `shareId` into API endpoints (`/api/documents/:id`, `/view`, `/download`, `/share`, `/shares/:shareId`).
- **Attack scenario:** User B logs in, observes their own document URL `/api/documents/<ownId>/view`, and replaces `<ownId>` with User A's document ID.
- **Security control implemented:** `authorizeDocumentAccess` checks `isValidObjectId`, loads the active `Document` from MongoDB, and verifies `doc.ownerId === req.user._id` or an active, non-revoked `Share` for `recipientId === req.user._id`. Non-existent or malformed IDs return `404`; unauthorized existing IDs return `403`.
- **Relevant backend files:** `server/middleware/authorizeDocument.js`, `server/routes/documentRoutes.js`
- **Automated test:** `server/tests/authorization.test.js` (`G1: blocks User B from accessing, viewing, downloading, or deleting User A private documents`)
- **Remaining limitations:** MongoDB `ObjectId` values carry creation-timestamp bytes; although authorization prevents access, switching external IDs to random UUIDs could further obscure creation time if desired.

## 2. Direct API Access (Bypassing Frontend UI)
- **Threat description:** An attacker invokes REST endpoints directly via `curl`, Postman, or scripts instead of using the React UI.
- **Attack scenario:** Attacker skips React route guards or hidden UI buttons and sends direct HTTP requests to `/api/documents/...`, `/api/audit`, or `/api/admin/overview`.
- **Security control implemented:** Every protected route executes `requireAuth`, `verifyCsrf` (for state-changing requests), and `authorizeDocumentAccess` / `requireAdmin` on the Express server. Frontend checks are purely UX conveniences.
- **Relevant backend files:** `server/middleware/auth.js`, `server/middleware/authorizeDocument.js`, `server/routes/documentRoutes.js`, `server/routes/adminRoutes.js`, `server/routes/auditRoutes.js`
- **Automated test:** `server/tests/authorization.test.js`, `server/tests/revocation.test.js`, `server/tests/audit.test.js` (all tests use direct HTTP calls via Supertest)
- **Remaining limitations:** Rate limiting on general API endpoints uses in-memory storage per Node process unless backed by a shared store (e.g., Redis) across horizontally scaled instances.

## 3. Unauthorized Document Downloads
- **Threat description:** A user without `DOWNLOAD` permission (either unshared or granted only `VIEW`) calls the download endpoint directly.
- **Attack scenario:** User B receives `VIEW` permission and requests `GET /api/documents/:id/download`.
- **Security control implemented:** `authorizeDocumentAccess(DOC_OPERATIONS.DOWNLOAD)` rejects any non-owner whose active `Share.permission !== 'DOWNLOAD'` with HTTP `403 DOWNLOAD_FORBIDDEN`.
- **Relevant backend files:** `server/middleware/authorizeDocument.js`, `server/controllers/documentController.js` (`downloadDocument`), `server/routes/documentRoutes.js`
- **Automated test:** `server/tests/sharing.test.js` (`G3: enforces VIEW vs DOWNLOAD permissions strictly on backend endpoints`)
- **Remaining limitations:** Once a browser renders a `VIEW` preview (PDF/image/text), client-side screenshots, screen recording, or browser DevTools memory inspection cannot be technically prevented by any web server.

## 4. Unauthorized Document Viewing
- **Threat description:** An unauthenticated user or non-shared authenticated user requests `GET /api/documents/:id/view`.
- **Attack scenario:** Attacker guesses or obtains a document ID and hits `/view` directly.
- **Security control implemented:** `requireAuth` rejects unauthenticated callers (`401`); `authorizeDocumentAccess(DOC_OPERATIONS.VIEW)` rejects non-owners lacking an active non-revoked share (`403`). View streams set `X-Content-Type-Options: nosniff`, `Cache-Control: no-store, no-cache, must-revalidate, private`, and `Content-Security-Policy: default-src 'none'; sandbox`.
- **Relevant backend files:** `server/middleware/auth.js`, `server/middleware/authorizeDocument.js`, `server/controllers/documentController.js` (`viewDocument`)
- **Automated test:** `server/tests/authorization.test.js`, `server/tests/revocation.test.js`
- **Remaining limitations:** Relies on user-agent compliance with `no-store` and `sandbox` headers.

## 5. Permission Escalation (Self-Granting Admin or Upgrading Share)
- **Threat description:** A user injects `role: "admin"` during registration/profile update, or a `VIEW` recipient attempts to alter their share to `DOWNLOAD` or share the document with others.
- **Attack scenario:** Attacker sends `{ "role": "admin" }` in `POST /api/auth/register` or `PUT /api/users/profile`, or calls `PATCH /api/documents/:docId/shares/:shareId` as a recipient.
- **Security control implemented:** `registerSchema` and `updateProfileSchema` use Zod `.strict()` to reject unknown fields like `role`; `User.role` is `immutable: true` and hardcoded to `'user'` on registration. Share creation/updates require `DOC_OPERATIONS.OWNER_MANAGE` (`allowAdminOverride: false`), rejecting recipients with `403`.
- **Relevant backend files:** `server/utils/validators.js`, `server/models/User.js`, `server/middleware/authorizeDocument.js`, `server/controllers/shareController.js`
- **Automated test:** `server/tests/auth.test.js`, `server/tests/security.test.js`, `server/tests/revocation.test.js`
- **Remaining limitations:** Administrative accounts must be provisioned carefully via environment-backed `npm run seed:admin` by trusted operators.

## 6. Revoked Access Through Old URLs
- **Threat description:** A previously authorized user bookmarks `/api/documents/:id/view` or `/download` and re-requests it after the owner revokes access.
- **Attack scenario:** Bob accesses `/view` while shared, Alice revokes Bob's share, and Bob immediately replays the identical URL.
- **Security control implemented:** No signed storage URLs or cached authorization decisions are used. Every request queries live MongoDB `Share` state (`isActive: true, revokedAt: null`), and responses send `Cache-Control: no-store`. `DELETE /api/documents/:documentId/shares/:shareId` atomically sets `isActive: false` and `revokedAt`.
- **Relevant backend files:** `server/controllers/shareController.js` (`revokeShare`), `server/middleware/authorizeDocument.js`, `server/controllers/documentController.js`
- **Automated test:** `server/tests/revocation.test.js` (`G2: revokes recipient access immediately across all endpoints and URLs`)
- **Remaining limitations:** Any file already downloaded locally under prior `DOWNLOAD` permission cannot be remotely deleted from the user's device.

## 7. Reuse of Share Tokens
- **Threat description:** If share links/tokens are issued, an attacker or revoked user reuses an old token after revocation or document deletion.
- **Attack scenario:** Attacker captures a previously valid share ID or URL and attempts to replay it after revocation or across another document.
- **Security control implemented:** TrustVault does not use bearer share tokens or pre-signed storage URLs at all; all access requires an authenticated user session bound to an active `Share` record in MongoDB (`documentId` + `recipientId` + `isActive: true` + `revokedAt: null`). `revokeShare` also scopes its filter to `{ _id: shareId, documentId: req.document._id, isActive: true, revokedAt: null }`.
- **Relevant backend files:** `server/models/Share.js`, `server/middleware/authorizeDocument.js`, `server/controllers/shareController.js`
- **Automated test:** `server/tests/revocation.test.js` (verifies double-revoke returns `404` and replayed document URLs return `403`)
- **Remaining limitations:** Future external/anonymous link sharing, if ever added, would require separate token revocation lists.

## 8. Session Hijacking & Session Fixation
- **Threat description:** An attacker steals a session identifier from `localStorage`, injects scripts via XSS, or fixes a pre-login session cookie.
- **Attack scenario:** XSS payload reads `localStorage` or `document.cookie`, or attacker plants a session ID prior to victim login.
- **Security control implemented:** Sessions are stored server-side in MongoDB (`connect-mongo`), never in `localStorage`. Cookies are `httpOnly: true`, `secure: true` in production, and `sameSite: 'none'` (cross-site HTTPS) or `'lax'` (dev). `login` calls `req.session.regenerate(...)` and rotates `csrfToken`. `logout` calls `req.session.destroy(...)` and clears the cookie.
- **Relevant backend files:** `server/app.js`, `server/controllers/authController.js`, `server/middleware/auth.js`
- **Automated test:** `server/tests/auth.test.js` (checks `HttpOnly`, CSRF token rotation on login, and `401` after logout) and `server/tests/security.test.js` (checks `401` after session expiry)
- **Remaining limitations:** Local HTTP development disables the `Secure` cookie flag automatically (`env.isProduction === false`); production must terminate TLS/HTTPS.

## 9. Brute-Force Login Attempts
- **Threat description:** Automated credential stuffing or password guessing against `/api/auth/login` or `/api/auth/register`.
- **Attack scenario:** Attacker sends rapid consecutive `POST /api/auth/login` requests with candidate passwords.
- **Security control implemented:** `createAuthLimiter()` (`express-rate-limit`) restricts authentication endpoints per IP within a 15-minute window and returns HTTP `429 RATE_LIMITED`. Login uses `bcrypt.compare` with a constant-time dummy hash fallback when an email does not exist, returning uniform `401 Invalid email or password`.
- **Relevant backend files:** `server/middleware/rateLimit.js`, `server/routes/authRoutes.js`, `server/controllers/authController.js`
- **Automated test:** `server/tests/security.test.js` (`enforces brute-force rate limiting on authentication endpoints`)
- **Remaining limitations:** IP-based in-memory rate limiting can be bypassed by distributed botnets across rotating IPs or reset on multi-instance restarts unless backed by a shared Redis store.

## 10. Malicious File Uploads (Spoofed MIME, HTML/SVG XSS, Executables, Oversized Files)
- **Threat description:** Attacker uploads executable scripts, HTML, or SVG containing `<script>`, or renames a malicious payload to `.pdf` / `.docx`.
- **Attack scenario:** Attacker uploads `<script>alert(1)</script>` named `payload.pdf` with `Content-Type: application/pdf`, or a `.zip` renamed to `.docx`, or a 50 MB denial-of-service file.
- **Security control implemented:** `upload.js` enforces `MAX_FILE_SIZE_BYTES` via `multer.memoryStorage()` after `requireAuth` and `verifyCsrf`. `validateUploadedFile` checks allowlisted extensions, verifies binary magic bytes (including `[Content_Types].xml` and `word/` inside `.docx` ZIP containers, and UTF-8 non-binary checks for `.txt`), rejects `.svg`/`.html`/executables, and stores the server-verified canonical MIME type.
- **Relevant backend files:** `server/middleware/upload.js`, `server/utils/fileValidation.js`, `server/controllers/documentController.js`
- **Automated test:** `server/tests/upload.test.js`, `server/tests/security.test.js`
- **Remaining limitations:** Magic-byte validation verifies format signatures rather than scanning embedded PDF JavaScript or Office macros with an antivirus engine (e.g., ClamAV).

## 11. Path Traversal
- **Threat description:** Attacker supplies `../../etc/passwd.txt` or `..\` sequences in upload filenames or storage paths.
- **Attack scenario:** Upload filename `../../evil/report.pdf` attempts to write outside the intended storage directory or inject headers via `Content-Disposition`.
- **Security control implemented:** `sanitizeOriginalFilename` strips directory paths via `path.basename`, removes control characters and path separators, and `uploadDocument` generates a purely random `vault/<ownerId>/<uuid><ext>` storage key. In local storage mode, `resolveSafeLocalPath` asserts `targetPath.startsWith(baseDir + path.sep)`.
- **Relevant backend files:** `server/utils/fileValidation.js`, `server/controllers/documentController.js`, `server/services/storageService.js`
- **Automated test:** `server/tests/upload.test.js` (`uploads valid PDF & PNG, hides storageKey, sanitizes traversal names, and logs once`)
- **Remaining limitations:** None known for upload/storage key generation since user filenames never enter storage keys.

## 12. MongoDB (NoSQL) Injection & Regex DoS
- **Threat description:** Attacker sends MongoDB query operator objects (`{ "$ne": null }`, `{ "$gt": "" }`) in JSON bodies or queries, or malicious regex characters in audit search.
- **Attack scenario:** Attacker sends `{ "email": { "$ne": null }, "password": { "$ne": "" } }` to `/api/auth/login` or `.*+?` patterns to `/api/audit?search=...`.
- **Security control implemented:** `rejectNoSqlInjection` recursively inspects `req.body`, `req.query`, and `req.params` and immediately rejects any `$`-prefixed key, `.` key, or prototype pollution key (`__proto__`, `constructor`, `prototype`) with `400`. Zod schemas validate exact string types, and `auditController` runs `escapeRegex` before building `$regex` queries.
- **Relevant backend files:** `server/middleware/sanitize.js`, `server/utils/validators.js`, `server/controllers/auditController.js`
- **Automated test:** `server/tests/auth.test.js` (`rejects invalid login, missing CSRF token, and NoSQL injection operators`)
- **Remaining limitations:** Input length limits are enforced on validated fields; extremely complex queries are avoided.

## 13. Cross-Site Request Forgery (CSRF)
- **Threat description:** A malicious third-party website tricks an authenticated user's browser into submitting a state-changing request (`POST /api/documents/upload`, `POST /share`, `DELETE /shares/...`, `DELETE /documents/...`).
- **Attack scenario:** Victim visits `evil.com`, which submits a hidden form or `fetch` request with cookies attached.
- **Security control implemented:** Synchronizer-token CSRF middleware (`verifyCsrf`) requires an `X-CSRF-Token` header on every `POST`/`PUT`/`PATCH`/`DELETE` request, compared in constant time (`crypto.timingSafeEqual`) against `req.session.csrfToken` stored server-side. Cross-site origins cannot read the token from `/api/auth/csrf-token` due to strict CORS.
- **Relevant backend files:** `server/middleware/csrf.js`, `server/controllers/authController.js`, `client/src/services/api.js`
- **Automated test:** `server/tests/auth.test.js` (verifies `403 CSRF_INVALID` when `X-CSRF-Token` is omitted)
- **Remaining limitations:** Relies on strict CORS origin configuration and XSS-free frontend rendering so third-party scripts cannot read the in-memory CSRF token.

## 14. CORS Misconfiguration
- **Threat description:** Wildcard `Access-Control-Allow-Origin: *` combined with credentials or overly permissive origin callbacks allows untrusted websites to invoke authenticated APIs.
- **Attack scenario:** Untrusted origin `https://evil-attacker.example` makes credentialed cross-origin requests to `/api/...`.
- **Security control implemented:** `app.js` configures `cors` with `credentials: true` and an explicit allowlist `env.allowedOrigins` parsed from `CLIENT_ORIGIN`. Disallowed origins fail the CORS callback (`403 CORS_DENIED`) and receive no `Access-Control-Allow-Origin` header.
- **Relevant backend files:** `server/app.js`, `server/config/env.js`, `server/middleware/errorHandler.js`
- **Automated test:** `server/tests/security.test.js` (`blocks requests from disallowed CORS origins`)
- **Remaining limitations:** Non-browser clients (like `curl`) do not enforce CORS, which is why server-side `requireAuth` and `verifyCsrf` remain mandatory.

## 15. Audit-Log Tampering
- **Threat description:** A user or compromised application path modifies an existing `AuditLog` entry to hide unauthorized views, shares, or deletions.
- **Attack scenario:** Caller invokes `PUT /api/audit/:id`, Mongoose `.updateOne()`, or directly alters a field in MongoDB.
- **Security control implemented:** No `PUT`/`PATCH` audit endpoints exist (`405 AUDIT_IMMUTABLE`). `AuditLog` schema marks all fields `immutable: true` and attaches Mongoose `pre` hooks blocking all update operations. Every record stores a SHA-256 `currentHash` over canonicalized payload + `previousHash`; `verifyAuditChain()` recomputes and validates every link against `AUDIT_GENESIS_HASH`.
- **Relevant backend files:** `server/models/AuditLog.js`, `server/services/auditService.js`, `server/controllers/auditController.js`, `server/routes/auditRoutes.js`
- **Automated test:** `server/tests/audit.test.js` (`G5` test covers API `405`, Mongoose hook rejection, and raw DB tamper detection)
- **Remaining limitations (CRITICAL):** A hash chain alone cannot stop a privileged database administrator (DBA) with direct MongoDB write access from rewriting the entire `AuditLog` collection and `AuditChainState` from the genesis hash forward. **Mitigation:** In production, restrict the application's MongoDB Atlas database user to `insert`/`find` only on `auditlogs` (or separate write-only/append-only Atlas role), ship audit events to an external immutable WORM/SIEM sink or object-locked backup bucket, and enable MongoDB Atlas continuous backups with retention locks.

## 16. Audit-Log Deletion
- **Threat description:** An attacker or insider deletes one or more audit entries to erase forensic evidence.
- **Attack scenario:** Caller sends `DELETE /api/audit/:id`, calls `AuditLog.deleteOne()`, or drops a row directly in MongoDB.
- **Security control implemented:** `DELETE /api/audit/:id` returns `405 AUDIT_IMMUTABLE`, Mongoose `pre` hooks block `deleteOne`/`deleteMany`/`findOneAndDelete`, and each record carries a monotonic `sequence` (`1..N`) plus `previousHash`. Deleting any entry breaks both sequence continuity and the `previousHash` chain in `verifyAuditChain()`.
- **Relevant backend files:** `server/models/AuditLog.js`, `server/services/auditService.js`, `server/routes/auditRoutes.js`
- **Automated test:** `server/tests/audit.test.js` (`G5` test deletes a DB record via native driver and verifies `verifyAuditChain()` returns `valid: false`)
- **Remaining limitations:** Same DBA/root-access caveat noted in Threat #15; enforce DB-level permissions and external immutable backups.

## 17. Concurrent Audit Writes Breaking the Hash Chain
- **Threat description:** Simultaneous audited actions read the same `lastHash` / `sequence` and fork or corrupt the hash chain or trigger duplicate-key failures.
- **Attack scenario:** Multiple users login, upload, or download concurrently (`Promise.all`).
- **Security control implemented:** `appendAuditLog` serializes appends through an in-process async queue combined with MongoDB replica-set ACID transactions (`withTransaction` on `AuditChainState`) when available, or an atomic lease lock on `AuditChainState` (`findOneAndUpdate` with `lockUntil`) on standalone MongoDB, backed by unique indexes on `sequence` and `currentHash`.
- **Relevant backend files:** `server/services/auditService.js`, `server/models/AuditChainState.js`, `server/models/AuditLog.js`
- **Automated test:** `server/tests/audit.test.js` (`maintains valid hash chain under high-concurrency audit writes` — 15 concurrent `Promise.all` appends)
- **Remaining limitations:** Under heavy multi-instance horizontal scaling on standalone (non-replica-set) MongoDB, lock polling introduces brief wait latency; MongoDB Atlas replica sets with native transactions are recommended for production.

## 18. Unauthorized Admin Access
- **Threat description:** A regular user accesses `/api/admin/*` system endpoints or reads another owner's audit logs.
- **Attack scenario:** Regular user requests `GET /api/admin/overview`, `GET /api/admin/documents`, or `GET /api/audit?documentId=<otherOwnerDocId>`.
- **Security control implemented:** `/api/admin/*` routes enforce `requireAuth` + `requireAdmin` (`req.user.role === 'admin'`). Non-admin `/api/audit` queries are scoped strictly to owned documents and own login events, and probing another owner's `documentId` returns `403`. Admin accounts can only be seeded via `server/utils/seedAdmin.js` using environment variables.
- **Relevant backend files:** `server/middleware/auth.js`, `server/routes/adminRoutes.js`, `server/controllers/auditController.js`, `server/utils/seedAdmin.js`
- **Automated test:** `server/tests/audit.test.js` (`prevents cross-user audit access and enforces admin-only endpoints`)
- **Remaining limitations:** Compromised `ADMIN_SEED_PASSWORD` or server shell access could allow admin account takeover; rotate admin credentials and restrict host access.

## 19. Storage Bucket Exposure
- **Threat description:** Uploaded documents are placed in a public bucket or exposed via public/long-lived signed URLs, allowing anyone with the URL to bypass backend authorization and revocation.
- **Attack scenario:** User downloads file directly from `https://<bucket>.supabase.co/storage/v1/object/public/...` even after share revocation.
- **Security control implemented:** `storageService.js` operates exclusively against private storage (`supabase` service role key without `getPublicUrl` or signed URLs, private `s3` without public ACLs, or non-served `local` directory outside `client/`). `Document.storageKey` has `select: false` and is never returned in API responses. All reads stream through backend authorization middleware.
- **Relevant backend files:** `server/services/storageService.js`, `server/models/Document.js`, `server/controllers/documentController.js`
- **Automated test:** `server/tests/upload.test.js` (verifies `storageKey` is never returned in JSON), `server/tests/authorization.test.js`, `server/tests/revocation.test.js`
- **Remaining limitations:** Operator must ensure the Supabase/S3 bucket itself is created with **Public = false** in the cloud provider console; cloud bucket permissions cannot be verified by local unit tests alone.

## 20. Sensitive Environment-Variable Leakage
- **Threat description:** Database URIs, `SESSION_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, S3 keys, or admin credentials leak into Git history, frontend bundles, or API error responses.
- **Attack scenario:** `.env` is committed to Git, credentials are placed in `VITE_*` variables, or an unhandled exception dumps `process.env` / stack trace to the HTTP client.
- **Security control implemented:** `.gitignore` ignores `.env` and `.env.*` (except `.env.example`) and `server/storage_private/`. Production `env.js` refuses to start without required variables and >= 32-char `SESSION_SECRET`. `errorHandler.js` returns sanitized JSON errors without stack traces, DB strings, or file paths. Frontend only uses `VITE_API_BASE_URL`.
- **Relevant backend files:** `.gitignore`, `.env.example`, `server/config/env.js`, `server/middleware/errorHandler.js`
- **Automated test:** Error-handling responses verified across `server/tests/*.test.js` (no stack traces or internal paths in 4xx/5xx responses)
- **Remaining limitations:** Secret scanning (e.g., GitHub Secret Scanning / `gitleaks`) in CI is recommended as an additional guardrail against accidental commits.
