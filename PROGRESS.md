# Phase tracker

All website work starts pending. Update after observing results.

| Phase | Weeks | Status | Evidence / blocker |
|---|---|---|---|
| [01 Local React and Worker setup](phases/01-foundation.md) | 1–2 | Done | `tsc -b`, `oxlint`, `vite build`, and 6 Vitest tests pass. Earlier `vcruntime140_1.dll` / `workerd.exe` blocker resolved; student verified T01 at `http://localhost:5173/` (`/`, `/login` reload, `/api/health` `"ok": true`, `/api/unknown` 404 `NOT_FOUND`). |
| [02 Local D1 and owner authentication](phases/02-identity.md) | 3 | Pending | — |
| [03 Onboarding and approval](phases/03-stores.md) | 4 | Pending | — |
| [04 Menu, delivery areas and media](phases/04-catalog.md) | 5 | Pending | — |
| [05 Customer storefront and themes](phases/05-storefront.md) | 6 | Pending | — |
| [06 Guest cart and checkout](phases/06-checkout.md) | 7 | Pending | — |
| [07 Owner queue and private tracking](phases/07-tracking.md) | 8 | Pending | — |
| [08 Custom request and quote conversion](phases/08-quotes.md) | 9 | Pending | — |
| [09 Manual receipts and deposits](phases/09-payments.md) | 10 | Pending | — |
| [10 Reports and simulated subscriptions](phases/10-reports.md) | 11 | Pending | — |
| [11 Integration tests and accessibility](phases/11-quality.md) | 12 | Pending | — |
| [12 Cloudflare and viva](phases/12-release.md) | 13–14 | Pending | — |

## Append a handoff after each session

- Date, phase, commit and local or remote environment
- Versions and relevant files changed
- Commands, observed exit codes and actual checks
- Test IDs and evidence paths, with private details removed
- Decisions, AI suggestions accepted or rejected and why
- Blockers and next exact task
- Student explanation in your own words

### Handoff — Phase 01 (2026-12-15)

- **Date, phase, commit, environment:** 2026-12-15, Phase 01 (`phases/01-foundation.md`), uncommitted initial workspace (Git initialized at `BakeFlow/` root), Local Windows environment only (no remote resources touched).
- **Installed versions:**
  - Node `v26.15.0`, npm `11.21.3`, Git `2.56.1.windows.2`
  - `react` `^19.3.1`, `react-dom` `^19.3.1`, `react-router-dom` `^7.18.7`, `hono` `^5.0.3`, `zod` `^4.6.7`
  - `vite` `^8.4.0`, `@cloudflare/vite-plugin` `^1.72.1`, `@vitejs/plugin-react` `^6.3.0`, `wrangler` `^4.173.1`, `vitest` `^5.1.2`, `typescript` `~7.0.2`, `oxlint` `^1.94.0`, `@cloudflare/workers-types` `^4.20261208.0`
- **Relevant files changed/created:**
  - Kit root: `.gitignore` (new), `PROGRESS.md` (updated), `docs/TESTS.md` (updated). All original kit files preserved.
  - `app/`: scaffolded via `create-cloudflare@2.76.0` (`--framework=react --platform=workers --variant=react-ts --no-deploy --no-git --no-agents --accept-defaults`), plus `package.json`, `wrangler.jsonc`, `tsconfig.app.json`, `tsconfig.worker.json`, `tsconfig.node.json`, `vitest.config.ts`, `worker-configuration.d.ts`, `index.html`, `shared/plans.ts`, `worker/index.ts`, `src/index.css`, `src/lib/api.ts`, `src/components/Layout.tsx`, `src/pages/HomePage.tsx`, `src/pages/LoginPage.tsx`, `src/pages/RegisterPage.tsx`, `src/pages/DemosPage.tsx`, `src/pages/NotFoundPage.tsx`, `src/App.tsx`, `tests/worker.test.ts`, `tests/plans.test.ts` (removed unused `src/App.css`).
- **Commands & observed outputs:**
  - `npx.cmd wrangler types --include-runtime=false` → Exit `0` (generated `worker-configuration.d.ts`).
  - `npm.cmd run typecheck` (`tsc -b`) → Exit `0`.
  - `npm.cmd test` (`vitest run`) → Exit `0` (`tests/plans.test.ts` 3/3 passed, `tests/worker.test.ts` 3/3 passed — 6/6 total).
  - `npm.cmd run lint` (`oxlint`) → Exit `0` (0 warnings, 0 errors on 16 files).
  - `npm.cmd run build` (`tsc -b && vite build`) → Exit `0` (built `dist/bakeflow_app/index.js` + `dist/client/`).
  - `npm.cmd run dev` (`vite`) → Exit `1` (`Error: write EOF` in `vite-plugin-cloudflare:dev` `configureServer`).
  - `npx.cmd wrangler dev --config dist/bakeflow_app/wrangler.json --port 8787` → Exit `1` (`X [ERROR] write EOF`).
  - `.\node_modules\@cloudflare\workerd-windows-64\bin\workerd.exe --version` → Exit `-1073741515` (`0xC0000135`, `STATUS_DLL_NOT_FOUND`); `Test-Path "$env:SystemRoot\System32\vcruntime140_1.dll"` returned `False`.
- **Test IDs & evidence:**
  - `T01`: Earlier agent run was **Blocked** due to missing `vcruntime140_1.dll`. Reconciled as **Pass** after local environment fix and manual browser verification by student (see Reconciliation below and `docs/TESTS.md`). Hono route unit tests for `/api/health` (200 JSON) and `/api/*` (404 JSON) also pass in `app/tests/worker.test.ts`.
- **Decisions:**
  - Added `@cloudflare/workers-types` and `wrangler types --include-runtime=false` so `tsc -b` and `vite build` succeed without needing `workerd` runtime type extraction.
  - Added `vitest.config.ts` (targeting `tests/**/*.test.ts` in Node) so unit/route tests run cleanly without starting `vite-plugin-cloudflare:dev`, while keeping `cloudflare()` in `vite.config.ts` for `vite dev` and `vite build`.
  - Configured `wrangler.jsonc` with `"not_found_handling": "single-page-application"` and `"run_worker_first": ["/api/*"]` so `/api/*` routes hit Hono before SPA fallback.
- **Blockers & next exact task:**
  - **Blocker:** None remaining for Phase 01 (earlier `C:\Windows\System32\vcruntime140_1.dll` missing blocker was resolved locally before browser verification).
  - **Next exact task:** Stage and commit Phase 01 changes from `BakeFlow/` root (`git commit -m "Complete phase 01"`), then start Phase 02 (`phases/02-identity.md`) when ready.
- **Student explanation:**
  - `worker/index.ts` runs Hono on the same origin as React: `/api/health` returns `{ data: { ok: true, service: "bakeflow", phase: "01-foundation", environment: "local" } }`, any unknown `/api/*` route returns JSON 404 `{ error: { code: "NOT_FOUND", message } }`, and React Router handles `/`, `/login`, `/register`, and `/demos` via SPA fallback in `wrangler.jsonc`.

### Reconciliation — Phase 01 Browser Verification (2026-12-15)

- **Environment & status:** Local dev server (`http://localhost:5173/`), Phase 01 complete (Phase 02 not started).
- **Reconciliation of earlier T01 blocker:** The earlier `workerd.exe` startup failure (`-1073741515` / missing `vcruntime140_1.dll`) has been resolved on the user's machine; the local Vite + Cloudflare Worker dev server started and served at `http://localhost:5173/`.
- **Manual browser verification reported by student (T01 — Pass):**
  - Home page renders at `http://localhost:5173/`.
  - `/login` reloads cleanly without 404 (confirming `single-page-application` fallback).
  - `/api/health` returns JSON with `"ok": true`.
  - `/api/unknown` returns JSON 404 with `NOT_FOUND` (confirming `run_worker_first: ["/api/*"]` and Hono JSON 404 handler).

