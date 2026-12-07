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
- **Git commit:** Initial commit (`Initial project setup`) — recorded in git history on branch `main`.
