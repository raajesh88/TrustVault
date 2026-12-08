# TrustVault — Secure Document Sharing System

**TrustVault** is a full-stack, security-first document sharing web application built for the **Snovasys Fresher Hiring Challenge 2026**. Every security boundary—authentication, session management, file signature verification, permission enforcement (`VIEW` vs `DOWNLOAD`), immediate access revocation, owner-only controls, and tamper-evident hash-chained audit logging—is enforced on the backend.

---

## Features

- **Server-Side Authentication & Sessions:**
  - Registration with email format validation, strong password policy, `bcrypt` hashing, and strict schema validation (blocks self-registration as admin).
  - Login with `req.session.regenerate(...)` (anti-session-fixation), persistent MongoDB session storage (`connect-mongo`), `HttpOnly` cookies, and brute-force rate limiting.
  - Session-bound `X-CSRF-Token` synchronizer protection on all mutating requests.
  - Zero tokens or session IDs stored in `localStorage`.
- **Secure Private Document Upload:**
  - Server-side validation of file extensions, MIME consistency, and binary magic bytes (PDF, DOCX OOXML structure, UTF-8 TXT, PNG, JPEG, GIF, WEBP).
  - Path-traversal filename sanitization and UUID-based `storageKey` (hidden via `select: false`).
  - Private storage adapter supporting **MongoDB Atlas GridFS (`gridfs`)**, **private S3-compatible buckets (`s3`)**, and **non-public local vault (`local`)** for development/testing.
- **Centralized Server-Side Authorization & Permission Levels:**
  - Every metadata, view, download, share, revoke, and delete request queries live MongoDB state—never cached permissions or long-lived signed storage URLs.
  - `VIEW`: Streams inline through the backend with `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and sandbox CSP; `/download` returns `403`.
  - `DOWNLOAD`: Permits both inline `/view` and attachment `/download` backend streams.
- **Immediate Access Revocation:**
  - `DELETE /api/documents/:documentId/shares/:shareId` atomically deactivates the share and records `revokedAt`, immediately rejecting any replayed document URLs or IDs.
- **Tamper-Evident Append-Only Audit Trail:**
  - SHA-256 hash-chained `AuditLog` with monotonic `sequence`, `previousHash`, `currentHash`, and genesis hash.
  - Concurrency-safe appends (MongoDB transactions when replica-set is available, or atomic `AuditChainState` lease lock + queue on standalone MongoDB).
  - Mongoose pre-hooks + HTTP `405` endpoints block updates/deletes; `/api/audit/verify` validates the entire chain.
- **Modern SaaS Dashboard (React + Vite):**
  - Clean white and dark-blue responsive layout with sidebar navigation, confirmation modals for destructive actions, safe in-app preview modal, and live statistics.

---

## Technology Stack

- **Frontend:** React.js, Vite, React Router, Axios, Lucide React, CSS3
- **Backend:** Node.js, Express.js, Helmet, CORS, `express-session`, `connect-mongo`, `express-rate-limit`, `bcrypt`, `multer` v2, `zod`
- **Database:** MongoDB / MongoDB Atlas + Mongoose
- **Storage:** Private MongoDB GridFS (`private_vault_files`), S3-compatible (`@aws-sdk/client-s3`), or private local directory
- **Testing:** Vitest + Supertest

---

## Project Structure

```text
.
├── client/                  # React + Vite frontend
│   ├── src/
│   │   ├── components/      # ConfirmModal, DocumentViewerModal, ProtectedRoute
│   │   ├── context/         # AuthContext (memory-only CSRF + session state)
│   │   ├── hooks/           # useAuth
│   │   ├── layouts/         # Responsive DashboardLayout
│   │   ├── pages/           # Login, Register, Dashboard, MyDocuments, SharedWithMe, Share, AuditLogs, Profile, Admin
│   │   ├── services/        # Axios client & formatting/download helpers
│   │   └── styles/          # White & dark-blue SaaS theme
│   └── vercel.json          # SPA rewrite configuration for Vercel
├── server/                  # Express + Mongoose backend
│   ├── config/              # env.js, db.js
│   ├── controllers/         # auth, user, document, share, audit, dashboard, admin
│   ├── middleware/          # auth, authorizeDocument, csrf, sanitize, rateLimit, upload, errorHandler
│   ├── models/              # User, Document, Share, AuditLog, AuditChainState
│   ├── routes/              # REST API route definitions
│   ├── services/            # auditService (hash chain), storageService (private buckets)
│   ├── tests/               # Vitest + Supertest security integration tests (G1-G5+)
│   └── utils/               # errors, validators, fileValidation, seedAdmin, initIndexes
├── .env.example             # Server environment variable template
├── render.yaml              # Render deployment blueprint
├── THREATS.md               # 20-threat security analysis & mitigations
├── PROMPTS.md               # Genuine dated AI engineering log
└── README.md
```

---

## Local Setup & Running

### 1. Prerequisites
- Node.js >= 20
- MongoDB (local MongoDB Server or MongoDB Atlas connection string)

### 2. Configure Environment Variables
Copy `.env.example` to `server/.env` and `client/.env.example` to `client/.env`:

```bash
cp .env.example server/.env
cp client/.env.example client/.env
```

Key `server/.env` variables:
- `NODE_ENV=development`
- `PORT=5000`
- `CLIENT_ORIGIN=http://localhost:5173`
- `MONGODB_URI=mongodb://127.0.0.1:27017/trustvault`
- `MONGODB_TEST_URI=mongodb://127.0.0.1:27017/trustvault_test`
- `SESSION_SECRET=<at-least-32-char-random-secret>`
- `STORAGE_PROVIDER=local` (for local dev), `gridfs` (persistent Atlas-backed storage), or `s3` (private S3-compatible bucket)

### 3. Install Dependencies
```bash
cd server && npm install
cd ../client && npm install
```

### 4. Initialize Indexes & Seed Admin (Optional)
```bash
cd server
npm run init:indexes
# Set ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD in server/.env first
npm run seed:admin
```
*Note: Do not commit `server/.env` or expose demo admin credentials in public repositories.*

### 5. Start Backend & Frontend
Backend (runs on `http://localhost:5000`):
```bash
cd server
npm run dev
```

Frontend (runs on `http://localhost:5173` with `/api` dev proxy):
```bash
cd client
npm run dev
```

---

## Running Automated Security Tests

The integration test suite runs against `MONGODB_TEST_URI` (`trustvault_test` by default) using Vitest and Supertest:

```bash
cd server
npm test
```

Covered gates & tests:
- `server/tests/auth.test.js` — Registration, bcrypt hashing, duplicate email rejection, session regeneration, HttpOnly cookies, CSRF validation, NoSQL operator rejection, logout invalidation.
- `server/tests/upload.test.js` — Private upload, magic-byte validation, traversal filename sanitization, `storageKey` redaction, oversized/spoofed file rejection.
- `server/tests/authorization.test.js` — **G1** (unauthorized access prevention, IDOR protection, security streaming headers, owner deletion).
- `server/tests/sharing.test.js` — **G3** (`VIEW` vs `DOWNLOAD` enforcement), duplicate active share prevention, **G4** owner-only share checks.
- `server/tests/revocation.test.js` — **G2** (immediate revocation across replayed URLs), **G4** (non-owner/recipient control blocking).
- `server/tests/audit.test.js` — **G5** (1:1 event logging, API/ORM immutability, DB tamper & deletion detection, 15-way concurrent hash chain writes, cross-user audit denial, admin authorization).
- `server/tests/security.test.js` — Expired session rejection, CORS origin enforcement, brute-force rate limiting (`429`), DOCX OOXML verification, live dashboard stats, profile role-escalation rejection.

---

## Security Architecture Highlights

1. **Zero Public Storage URLs:** Files are uploaded to private storage and streamed exclusively through `/api/documents/:id/view` and `/api/documents/:id/download` after real-time MongoDB authorization checks.
2. **Immediate Revocation:** Because no long-lived signed URLs or permission caches exist, `DELETE /api/documents/:documentId/shares/:shareId` takes effect on the very next HTTP request.
3. **Tamper-Evident Audit Chain:** Every security-relevant event computes `SHA-256(canonical({ sequence, actorId, action, documentId, timestamp, metadata, previousHash }))`. See `THREATS.md` for full threat analysis and database-level hardening recommendations.

---

## Deployment Guide (Vercel + Render + MongoDB Atlas)

1. **MongoDB Atlas:** Create a cluster, restrict IP access (allow `0.0.0.0/0` for dynamic PaaS hosts), create an application DB user, and copy the SRV connection string to `MONGODB_URI` (targeting `/trustvault`).
2. **Private File Storage (`gridfs` or `s3`):**
   - **Default (`STORAGE_PROVIDER=gridfs`):** Files are stored privately inside MongoDB Atlas GridFS (`private_vault_files`) and streamed solely through backend authorization—persisting across Render restarts with no external bucket needed.
   - **Optional S3-compatible (`STORAGE_PROVIDER=s3`):** Configure a private bucket (`Block Public Access = ON`) and set `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `S3_BUCKET`.
3. **Backend (Render):**
   - Deploy `server/` using [render.yaml](render.yaml) (`Root Directory: server`, `Build Command: npm install`, `Start Command: npm start`).
   - Set environment variables: `NODE_ENV=production`, `CLIENT_ORIGIN=https://<your-vercel-domain>`, `MONGODB_URI`, `MONGODB_DB_NAME=trustvault`, `SESSION_SECRET` (64+ random chars), `STORAGE_PROVIDER=gridfs`.
   - Run `npm run init:indexes` and `npm run seed:admin` in Render's one-off shell.
4. **Frontend (Vercel):**
   - Deploy `client/` (`Root Directory: client`, `Build Command: npm run build`, `Output Directory: dist`).
   - `client/vercel.json` handles React Router SPA rewrites.
   - Set `VITE_API_BASE_URL=https://<your-render-backend>.onrender.com/api`.
5. **Cross-Site Cookie Note:** Because Vercel and Render live on different domains, production mode automatically sets `SameSite=None; Secure; HttpOnly` on the session cookie alongside `X-CSRF-Token` validation and strict `CLIENT_ORIGIN` CORS.

---

## Known Limitations

- **Client-side capture:** Standard browser screenshots or copying rendered text during an authorized `VIEW` session cannot be prevented by web servers.
- **Privileged DBA threat:** A database administrator with raw write access to MongoDB can rewrite the entire audit collection from genesis; see `THREATS.md` (#15–#16) for Atlas RBAC and external WORM log-shipping recommendations.
- **In-memory rate limiting:** Default `express-rate-limit` counters are per Node process; multi-instance horizontal scaling should attach a Redis store.
