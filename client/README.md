# TrustVault Web Client

React + Vite frontend for the **TrustVault** secure document sharing system.

## Scripts

```bash
npm install
npm run dev      # Start Vite dev server on http://localhost:5173 (proxies /api -> http://localhost:5000)
npm run lint     # Run oxlint checks
npm run build    # Build production bundle into dist/
npm run preview  # Preview production build locally
```

## Environment & Deployment

- In local development (`vite.config.js`), `/api` requests proxy directly to `http://localhost:5000`.
- In Vercel production (`vercel.json`), `/api/(.*)` rewrites proxy through Vercel to the Render backend so session cookies remain first-party; leave `VITE_API_BASE_URL` unset (or `/api`).
- See the root [README.md](../README.md) for full architecture, backend setup, and security test instructions.
