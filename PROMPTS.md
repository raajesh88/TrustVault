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
- **Git commit:** Committed on `main` as `"Add secure document upload"` (see `git log` for hash).
