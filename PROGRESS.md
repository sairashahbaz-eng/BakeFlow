# Phase tracker

All website work starts pending. Update after observing results.

| Phase | Weeks | Status | Evidence / blocker |
|---|---|---|---|
| [01 Local React and Worker setup](phases/01-foundation.md) | 1â€“2 | Done | `tsc -b`, `oxlint`, `vite build`, and 6 Vitest tests pass. Earlier `vcruntime140_1.dll` / `workerd.exe` blocker resolved; student verified T01 at `http://localhost:5173/` (`/`, `/login` reload, `/api/health` `"ok": true`, `/api/unknown` 404 `NOT_FOUND`). |
| [02 Local D1 and owner authentication](phases/02-identity.md) | 3 | Done | `better-auth@1.7.30` + `kysely-d1@0.4.0` mounted; `0001_auth.sql` & `0002_admins.sql` applied locally; `tsc -b`, `oxlint`, `vite build`, 9/9 Vitest tests, and live `http://localhost:5173/` T02 HTTP checks pass. |
| [03 Onboarding and approval](phases/03-stores.md) | 4 | Done | `0003_bakeries.sql` applied locally; `tsc -b` (0), `oxlint` (0), `vite build` (0), 12/12 Vitest tests (incl. T03/T04), manual browser verification (`sara-bakes` & `cocoa-house`), and live duplicate-slug `409 DUPLICATE_SLUG` check pass. |
| [04 Menu, delivery areas and media](phases/04-catalog.md) | 5 | In Progress | `0004_catalog_media.sql` applied locally, `MEDIA` R2 binding & types generated, `tsc -b` (0), `oxlint` (0 warnings/errors), `vite build` (0), and 14/14 Vitest tests pass (including `tests/catalog.test.ts` T05 & T06). Pending: manual browser verification at `http://localhost:5173/`. |
| [05 Customer storefront and themes](phases/05-storefront.md) | 6 | In Progress | `StorefrontLayout`, `StorefrontPage`, `ProductDetailPage`, per-shop `localStorage` cart, and 16/16 Vitest tests pass. Manual verification: T08 Pass (keyboard Tab + 360px/1280px no overflow); T07 partial (per-shop cart & refresh verified; multi-weight price change unverified because tested products had 1 weight option). |
| [06 Guest cart and checkout](phases/06-checkout.md) | 7 | Done | `0005_orders.sql` applied locally; `shared/orders.ts`, `worker/db/orders.ts`, `CartCheckoutPage.tsx`, `tsc -b` (0), `oxlint` (0), `vite build` (0, `SECRETS_IN_DIST=0`), and 20/20 Vitest tests (incl. `tests/orders.test.ts` T09/T10/T11) pass. |
| [07 Owner queue and private tracking](phases/07-tracking.md) | 8 | Done | `/api/owner/orders`, `/api/owner/orders/:id/status`, `/api/track` (bearer + `private, no-store`), `OwnerOrdersPage`, `TrackOrderPage`, `tsc -b` (0), `oxlint` (0), `vite build` (0), and 22/22 Vitest tests (incl. `tests/tracking.test.ts` T12 & T13) pass. |
| [08 Custom request and quote conversion](phases/08-quotes.md) | 9 | Done | `0006_quotes.sql` applied locally; `/api/stores/:slug/requests`, `/api/request`, `/api/request/decision`, `/api/owner/requests`, `CustomRequestPage`, `RequestTrackPage`, `OwnerRequestsPage`, `tsc -b` (0), `oxlint` (0), `vite build` (0), and 24/24 Vitest tests (incl. `tests/quotes.test.ts` T14 & T15) pass. |
| [09 Manual receipts and deposits](phases/09-payments.md) | 10 | Done | `0007_payments.sql` applied locally; `/api/track/proofs`, `/api/owner/payments`, `/api/owner/payments/:id`, `/api/owner/orders/:id/cash`, `OwnerPaymentsPage`, `tsc -b` (0), `oxlint` (0), `vite build` (0), and 26/26 Vitest tests (incl. `tests/payments.test.ts` T16 & T17) pass. |
| [10 Reports and simulated subscriptions](phases/10-reports.md) | 11 | Done | 2026-12-17 |
| [11 Integration tests and accessibility](phases/11-quality.md) | 12 | Done | Automated (`29/29` tests, `T20` pass, `typecheck`, `lint`, `build`) + manual browser verification pass (360px/1280px, keyboard Tab/focus, empty states, Sara tenant isolation, online recovery; offline showed `"Failed to fetch"`). |
| [12 Cloudflare and viva](phases/12-release.md) | 13â€“14 | In Progress | Local preflight & `wrangler deploy --dry-run` pass (`0`); remote deployment & `T21` pending explicit publish request. |

## Append a handoff after each session

- Date, phase, commit and local or remote environment
- Versions and relevant files changed
- Commands, observed exit codes and actual checks
- Test IDs and evidence paths, with private details removed
- Decisions, AI suggestions accepted or rejected and why
- Blockers and next exact task
- Student explanation in your own words

### Handoff â€” Phase 01 (2026-12-15)

- **Date, phase, commit, environment:** 2026-12-15, Phase 01 (`phases/01-foundation.md`), uncommitted initial workspace (Git initialized at `BakeFlow/` root), Local Windows environment only (no remote resources touched).
- **Installed versions:**
  - Node `v26.15.0`, npm `11.21.3`, Git `2.56.1.windows.2`
  - `react` `^19.3.1`, `react-dom` `^19.3.1`, `react-router-dom` `^7.18.7`, `hono` `^5.0.3`, `zod` `^4.6.7`
  - `vite` `^8.4.0`, `@cloudflare/vite-plugin` `^1.72.1`, `@vitejs/plugin-react` `^6.3.0`, `wrangler` `^4.173.1`, `vitest` `^5.1.2`, `typescript` `~7.0.2`, `oxlint` `^1.94.0`, `@cloudflare/workers-types` `^4.20261208.0`
- **Relevant files changed/created:**
  - Kit root: `.gitignore` (new), `PROGRESS.md` (updated), `docs/TESTS.md` (updated). All original kit files preserved.
  - `app/`: scaffolded via `create-cloudflare@2.76.0` (`--framework=react --platform=workers --variant=react-ts --no-deploy --no-git --no-agents --accept-defaults`), plus `package.json`, `wrangler.jsonc`, `tsconfig.app.json`, `tsconfig.worker.json`, `tsconfig.node.json`, `vitest.config.ts`, `worker-configuration.d.ts`, `index.html`, `shared/plans.ts`, `worker/index.ts`, `src/index.css`, `src/lib/api.ts`, `src/components/Layout.tsx`, `src/pages/HomePage.tsx`, `src/pages/LoginPage.tsx`, `src/pages/RegisterPage.tsx`, `src/pages/DemosPage.tsx`, `src/pages/NotFoundPage.tsx`, `src/App.tsx`, `tests/worker.test.ts`, `tests/plans.test.ts` (removed unused `src/App.css`).
- **Commands & observed outputs:**
  - `npx.cmd wrangler types --include-runtime=false` â†’ Exit `0` (generated `worker-configuration.d.ts`).
  - `npm.cmd run typecheck` (`tsc -b`) â†’ Exit `0`.
  - `npm.cmd test` (`vitest run`) â†’ Exit `0` (`tests/plans.test.ts` 3/3 passed, `tests/worker.test.ts` 3/3 passed â€” 6/6 total).
  - `npm.cmd run lint` (`oxlint`) â†’ Exit `0` (0 warnings, 0 errors on 16 files).
  - `npm.cmd run build` (`tsc -b && vite build`) â†’ Exit `0` (built `dist/bakeflow_app/index.js` + `dist/client/`).
  - `npm.cmd run dev` (`vite`) â†’ Exit `1` (`Error: write EOF` in `vite-plugin-cloudflare:dev` `configureServer`).
  - `npx.cmd wrangler dev --config dist/bakeflow_app/wrangler.json --port 8787` â†’ Exit `1` (`X [ERROR] write EOF`).
  - `.\node_modules\@cloudflare\workerd-windows-64\bin\workerd.exe --version` â†’ Exit `-1073741515` (`0xC0000135`, `STATUS_DLL_NOT_FOUND`); `Test-Path "$env:SystemRoot\System32\vcruntime140_1.dll"` returned `False`.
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

### Reconciliation â€” Phase 01 Browser Verification (2026-12-15)

- **Environment & status:** Local dev server (`http://localhost:5173/`), Phase 01 complete (Phase 02 not started).
- **Reconciliation of earlier T01 blocker:** The earlier `workerd.exe` startup failure (`-1073741515` / missing `vcruntime140_1.dll`) has been resolved on the user's machine; the local Vite + Cloudflare Worker dev server started and served at `http://localhost:5173/`.
- **Manual browser verification reported by student (T01 â€” Pass):**
  - Home page renders at `http://localhost:5173/`.
  - `/login` reloads cleanly without 404 (confirming `single-page-application` fallback).
  - `/api/health` returns JSON with `"ok": true`.
  - `/api/unknown` returns JSON 404 with `NOT_FOUND` (confirming `run_worker_first: ["/api/*"]` and Hono JSON 404 handler).

### Handoff â€” Phase 02 (2026-12-15)

- **Date, phase, commit, environment:** 2026-12-15, Phase 02 (`phases/02-identity.md`), uncommitted workspace, Local Windows + Local D1 (`bakeflow-demo`, no remote resources modified).
- **Installed & pinned versions:**
  - `better-auth@1.7.30`, `kysely@0.29.9`, `kysely-d1@0.4.0`, `@cloudflare/workers-types@^5.20261214.1`
  - Existing Phase 01 packages unchanged (`react ^19.3.1`, `hono ^5.0.3`, `react-router-dom ^7.18.7`, `zod ^4.6.7`, `vite ^8.4.0`, `wrangler ^4.173.1`, `vitest ^5.1.2`, `typescript ~7.0.2`, `oxlint ^1.94.0`).
- **Relevant files changed/created:**
  - `app/wrangler.jsonc` (`nodejs_compat`, local `DB` binding `bakeflow-demo`, `migrations_dir: "migrations"`), `app/package.json`, `app/package-lock.json`, `app/README.md` (local setup + admin provisioning guide)
  - Secrets: `app/.dev.vars.example` (committed safe template), `app/.dev.vars` (git-ignored local secrets only)
  - Migrations: `app/migrations/0001_auth.sql` (generated offline from `better-auth@1.7.30` Kysely SQLite schema), `app/migrations/0002_admins.sql` (`admins` table)
  - Worker & auth: `app/worker/auth/index.ts`, `app/worker/auth/guards.ts`, `app/worker/db/admins.ts`, `app/worker/index.ts`, `app/worker-configuration.d.ts`
  - Frontend: `app/src/lib/auth-client.ts`, `app/src/lib/auth-hook.ts`, `app/src/lib/auth-context.tsx`, `app/src/lib/api.ts`, `app/src/components/Layout.tsx`, `app/src/pages/LoginPage.tsx`, `app/src/pages/RegisterPage.tsx`, `app/src/pages/DashboardPage.tsx`, `app/src/pages/AdminPage.tsx`, `app/src/pages/HomePage.tsx`, `app/src/App.tsx`, `app/src/index.css`
  - Tests & config: `app/tsconfig.json`, `app/tsconfig.worker.json`, `app/tsconfig.test.json`, `app/tests/helpers/mock-d1.ts`, `app/tests/auth.test.ts`, `app/tests/worker.test.ts`
  - Docs: `PROGRESS.md`, `docs/TESTS.md`
- **Commands & observed outputs:**
  - `npx.cmd wrangler d1 migrations apply bakeflow-demo --local` â†’ Exit `0` (`0001_auth.sql` and `0002_admins.sql` applied).
  - `npx.cmd wrangler d1 execute bakeflow-demo --local --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"` â†’ Exit `0` (`account`, `admins`, `d1_migrations`, `session`, `sqlite_sequence`, `user`, `verification`).
  - `npm.cmd run typecheck` (`tsc -b`) â†’ Exit `0`.
  - `npm.cmd test` (`vitest run`) â†’ Exit `0` (3 files, **9/9 tests passed**: `plans.test.ts` 3/3, `worker.test.ts` 3/3, `auth.test.ts` 3/3).
  - `npm.cmd run lint` (`oxlint`) â†’ Exit `0` (0 warnings, 0 errors across 26 files).
  - `npm.cmd run build` (`tsc -b && vite build`) â†’ Exit `0`.
  - Live `T02` HTTP verification against `npm.cmd run dev` (`http://localhost:5173/`) + local D1 â†’ Exit `0`:
    - Seeded fictional users `sara@bakeflow.local`, `cocoa@bakeflow.local`, `admin@bakeflow.local` via `/api/auth/sign-up/email`.
    - Provisioned the fictional demo administrator into the local `admins` table via `wrangler d1 execute --local`.
    - `sara@bakeflow.local`: login `200`, repeated `/api/me` `200` (`role: "owner"`), `/api/owner/dashboard` `200`, `/api/admin/summary` `403` (`FORBIDDEN`), sign-out `200`, post-logout `/api/me` & `/api/owner/dashboard` `401`.
    - `admin@bakeflow.local`: `/api/me` `200` (`role: "admin"`), `/api/admin/summary` `200` (`{ usersCount: 3, adminsCount: 1, bakeriesCount: 0 }`).
- **Test IDs & evidence:**
  - `T02`: **Pass** (automated Vitest `tests/auth.test.ts` + live HTTP/D1 verification at `http://localhost:5173/`). Visual browser click-through instructions provided to student.
- **Decisions:**
  - Chose `better-auth@1.7.30` with `kysely@0.29.9` + `kysely-d1@0.4.0` (`nodejs_compat` enabled) so auth uses D1 natively without an extra ORM on business tables.
  - Generated `0001_auth.sql` offline via `better-auth/db/migration`'s `getMigrations` (`compileMigrations()`) against an in-memory SQLite dialect, keeping `0002_admins.sql` separate per `AGENTS.md`.
  - Removed any public role selector from `/register`; admin assignment is strictly via the `admins` table and documented CLI provisioning in `app/README.md`.
- **Blockers & next exact task:**
  - **Blockers:** None (temporary daemon dev server stopped after checks so port `5173` is free for user).
  - **Next exact task:** User runs `npm.cmd run dev` in `app/` to visually verify `T02` in browser, commits Phase 02 from `BakeFlow/` root, and then starts Phase 03 (`phases/03-stores.md`) when ready.
- **Student explanation:**
  - Better Auth stores user accounts, password hashes, and session cookies in local D1 (`user`, `account`, `session`). Every public signup only creates a normal owner; the Worker checks the separate `admins` table by `user_id` on the server so a normal owner gets HTTP `403` on `/api/admin/summary`, and signing out deletes the session so refresh/dashboard calls return `401`.

### Handoff â€” Phase 03 (2026-12-16)

- **Date, phase, commit, environment:** 2026-12-16, Phase 03 (`phases/03-stores.md`), uncommitted workspace, Local Windows + Local D1 (`bakeflow-demo`, `http://localhost:5173/`, no remote resources modified).
- **Versions:** Same pinned dependencies from Phases 01â€“02 (`better-auth@1.7.30`, `kysely@0.29.9`, `kysely-d1@0.4.0`, `hono@^5.0.3`, `react@^19.3.1`, `react-router-dom@^7.18.7`, `zod@^4.6.7`, `vite@^8.4.0`, `wrangler@^4.173.1`, `vitest@^5.1.2`, `typescript~7.0.2`, `oxlint@^1.94.0`).
- **Relevant files changed/created in Phase 03:**
  - Migration & repository: `app/migrations/0003_bakeries.sql` (`bakeries` table, unique `owner_id` & `slug`, status/published/plan CHECK constraints), `app/worker/db/bakeries.ts`
  - Shared schemas & Worker routes: `app/shared/bakery.ts`, `app/shared/plans.ts`, `app/worker/index.ts` (`/api/bakery`, `/api/owner/store`, `/api/owner/dashboard`, `/api/me`, `/api/admin/summary`, `/api/admin/bakeries`, `/api/admin/bakeries/:id`, `/api/stores`, `/api/stores/:slug`)
  - Frontend: `app/src/lib/api.ts`, `app/src/pages/SetupPage.tsx`, `app/src/pages/StorefrontPage.tsx`, `app/src/pages/DashboardPage.tsx`, `app/src/pages/AdminPage.tsx`, `app/src/pages/DemosPage.tsx`, `app/src/pages/HomePage.tsx`, `app/src/components/Layout.tsx`, `app/src/App.tsx`, `app/src/index.css`
  - Tests: `app/tests/helpers/mock-d1.ts`, `app/tests/plans.test.ts`, `app/tests/worker.test.ts`, `app/tests/auth.test.ts`, `app/tests/stores.test.ts`
  - Docs: `PROGRESS.md`, `docs/TESTS.md`
- **Commands & observed outputs:**
  - `npx.cmd wrangler d1 migrations apply bakeflow-demo --local` â†’ Exit `0` (`0003_bakeries.sql` applied; `bakeries` table verified).
  - `npm.cmd run typecheck` (`tsc -b`) â†’ Exit `0`.
  - `npm.cmd test` (`vitest run`) â†’ Exit `0` (4 files, **12/12 tests passed**: `plans.test.ts` 3/3, `worker.test.ts` 3/3, `auth.test.ts` 3/3, `stores.test.ts` 3/3 covering `T03` & `T04`).
  - `npm.cmd run lint` (`oxlint`) â†’ Exit `0` (0 warnings, 0 errors across 31 files).
  - `npm.cmd run build` (`tsc -b && vite build`) â†’ Exit `0`.
  - Live `http://localhost:5173/` + local D1 verification:
    - Student manual verification: Sara Bakes (`sara-bakes`) registered, approved by admin, published by owner, and verified on storefront; then suspended by admin and confirmed unavailable publicly; Cocoa House (`cocoa-house`) created via separate owner account (`cocoa@bakeflow.local`), approved by admin on `premium` plan, published, and verified in public directory; Sara Owner confirmed to see only `Sara Bakes`, not `Cocoa House`.
    - Live duplicate-slug API check (`POST http://localhost:5173/api/bakery` with `slug: "sara-bakes"`):
      - Existing Cocoa Owner (`cocoa@bakeflow.local`, already owning `cocoa-house`) â†’ HTTP `409` `{"error":{"code":"ALREADY_EXISTS","message":"Each owner account may create only one bakery."}}`.
      - Authenticated account with no bakery (`admin@bakeflow.local`) â†’ HTTP `409` `{"error":{"code":"DUPLICATE_SLUG","message":"This bakery slug is already taken.","fields":{"slug":"This slug is already in use. Choose a different one."}}}`.
      - Read-only `SELECT` on `bakeries` confirmed `cocoa-house` (`approved`, `published: 1`, `premium`) and `sara-bakes` (`suspended`, `published: 1`, `free`) remained unchanged.
    - Read-only public API check: `GET /api/health` â†’ `200`; `GET /api/stores` â†’ `200` (lists `cocoa-house`, excludes suspended `sara-bakes`); `GET /api/stores/sara-bakes` â†’ `404`; `GET /api/stores/cocoa-house` â†’ `200`.
- **Test IDs & evidence:**
  - `T03`: **Pass** (`tests/stores.test.ts` + student manual session + live `409 DUPLICATE_SLUG` / `404` suspended check).
  - `T04`: **Pass** (`tests/stores.test.ts` + student manual session confirming Sara Owner sees only `Sara Bakes` and `Cocoa House` stays isolated).
  - See `docs/TESTS.md` Results log.
- **Decisions & remaining limitations:**
  - Preserved `published` flag across `suspend` / `reinstate` so suspension hides the public store and blocks owner edits (`403 STORE_SUSPENDED`), while reinstatement restores prior publication state (`docs/SCOPE.md`).
  - **Remaining limitations:** `sara-bakes` remains in `suspended` status in local D1 from the student's manual suspension verification (so it stays hidden until reinstated in Admin Console); Vitest integration tests use an in-memory `node:sqlite` D1 shim alongside live `http://localhost:5173/` D1 verification; product catalog, delivery areas, and R2 media uploads belong to Phases 04â€“05.
- **Blockers & next exact task:**
  - **Blockers:** None for Phase 03.
  - **Next exact task:** Review and commit Phase 03 changes when ready, optionally reinstate `sara-bakes` in Admin Console if both demo stores should appear together, then start Phase 04 (`phases/04-catalog.md`).
- **Student explanation:**
  - Each bakery row has `owner_id` (unique per user) and `slug` (unique, normalized lowercase max 40 chars, frozen after creation). Public browsing (`/api/stores` and `/api/stores/:slug`) only returns rows where `status = 'approved'` AND `published = 1`, so pending, rejected, unpublished, or suspended stores stay hidden (`404`), while owner reads and updates always filter by `owner_id` from the server session.

### Handoff â€” Phase 04 (In Progress, 2026-12-16)

- **Date, phase, environment:** 2026-12-16, Phase 04 (`phases/04-catalog.md`), uncommitted workspace, Local Windows + Local D1 (`bakeflow-demo`) + Local R2 (`MEDIA` binding).
- **Verified progress:**
  - `migrations/0004_catalog_media.sql` applied locally (`No migrations to apply!`); `wrangler.jsonc` binds `MEDIA` (`bakeflow-demo-media`); `wrangler types --include-runtime=false` regenerated `MEDIA: R2Bucket` in `worker-configuration.d.ts`.
  - `npm.cmd test` (`vitest run`) â†’ Exit `0` (**5 files, 14/14 tests passed**: `plans.test.ts` 3/3, `worker.test.ts` 3/3, `auth.test.ts` 3/3, `stores.test.ts` 3/3, `catalog.test.ts` 2/2 covering **T05** & **T06**).
  - `npm.cmd run typecheck` (`tsc -b`) â†’ Exit `0`.
  - `npm.cmd run lint` (`oxlint`) â†’ Exit `0` (0 warnings, 0 errors across 38 files).
  - `npm.cmd run build` (`tsc -b && vite build`) â†’ Exit `0`.
- **Remaining Phase 04 work:**
  - Seed Sara Bakes and Cocoa House catalog/area fixtures (`2 lb Fudge` at PKR 2,800, `Central` delivery at PKR 250) and run manual browser verification at `http://localhost:5173/` (`/dashboard/catalog`, `/store/:slug`).

### Handoff â€” Phase 05 (In Progress, 2026-12-16)

- **Date, phase, environment:** 2026-12-16, Phase 05 (`phases/05-storefront.md`), uncommitted workspace, Local Windows (`http://localhost:5173/`, no remote resources modified).
- **Implemented in `app/`:**
  - `src/lib/cart.ts`: Per-shop `localStorage` cart (`bakeflow.cart.v1:<slug>`) storing only item/variant/quantity (1â€“10) and no contact or payment data, plus `buildWhatsAppUrl`.
  - `src/lib/api.ts`: Added `fetchPublicStoreProducts` and `fetchPublicProductById`.
  - `src/components/StorefrontLayout.tsx`: Reusable themed storefront header with logo/monogram, `--store-accent`, and live per-shop cart drawer.
  - `src/pages/StorefrontPage.tsx`: Category filter pills, 2-col mobile / 4-col desktop product grid, gallery (when `galleryEnabled`), about, delivery areas, FAQ, WhatsApp link, and loading/empty/404 states.
  - `src/pages/ProductDetailPage.tsx` & `src/App.tsx`: `/store/:slug/products/:id` with weight/variant radio group updating PKR price live, quantity 1â€“10, and add-to-cart.
  - `src/index.css`: Responsive 360px (2-col product grid, 44px touch targets) and 1024px+ (4-col product grid) styles.
  - `tests/cart.test.ts`: Automated T07 per-shop cart isolation and WhatsApp link tests.
- **Commands & observed outputs:**
  - `npm.cmd test` (`vitest run`) â†’ Exit `0` (**6 files, 16/16 tests passed**: `cart.test.ts` 2/2, `plans.test.ts` 3/3, `worker.test.ts` 3/3, `auth.test.ts` 3/3, `catalog.test.ts` 2/2, `stores.test.ts` 3/3).
  - `npm.cmd run typecheck` (`tsc -b`) â†’ Exit `0`.
  - `npm.cmd run lint` (`oxlint`) â†’ Exit `0` (0 warnings, 0 errors across 42 files).
  - `npm.cmd run build` (`tsc -b && vite build`) â†’ Exit `0`.
- **Manual browser verification (2026-12-16, `http://localhost:5173/`):**
  - Sara Bakes storefront displayed 5 published cakes; Cocoa House storefront loaded its empty-menu state.
  - Added 1 Oreo Cake (special) to Sara Bakes cart (1 item, Rs 2,000); persisted after page refresh while Cocoa House cart remained empty (0 items, Rs 0), confirming per-shop cart isolation.
  - Product detail displayed weight option, price, quantity control, and Add to Cart button; tested products had only one weight option, so switching between different weights and verifying a price change remains unverified.
  - **T08 (Pass):** Keyboard Tab navigation moved sequentially through controls and links; both storefronts verified at 360px and 1280px with correct layouts and no visible horizontal overflow (no screenshots saved).

### Handoff â€” Phase 06 (2026-12-16)

- **Date, phase, environment:** 2026-12-16, Phase 06 (`phases/06-checkout.md`), uncommitted workspace, Local Windows + Local D1 (`bakeflow-demo`, no remote resources modified).
- **Implemented in `app/`:**
  - `migrations/0005_orders.sql` applied locally: `orders`, `items`, and `events` tables with composite FKs, indexes, and integrity `CHECK` constraints.
  - `shared/orders.ts`: Karachi date helpers (`getTomorrowKarachiDateString`, `isValidServiceDate`), Pakistani phone validation, `CheckoutRequestSchema`, and pure `calculateOrderTotals`.
  - `worker/db/orders.ts` & `worker/index.ts`: `POST /api/stores/:slug/orders` with `Idempotency-Key` retry hashing, HMAC-derived `/track#<secret>` link, server-side variant/area resolution, atomic `db.batch` (`orders` + `items` + `events`), and `409` on conflicting retry payload or stale `expectedTotal`.
  - `src/pages/CartCheckoutPage.tsx`, `src/components/StorefrontLayout.tsx`, `src/lib/api.ts`, `src/App.tsx`: `/store/:slug/cart` and `/store/:slug/checkout` with delivery/pickup, Karachi date/slot, COD/transfer selection, confirmation with copy-link, and clearing only the checked-out shop's cart.
  - `tests/orders.test.ts`: Unit & integration tests covering **T09**, **T10**, and **T11**.
- **Commands & observed outputs:**
  - `npx.cmd wrangler d1 migrations apply bakeflow-demo --local` â†’ Exit `0` (`0005_orders.sql` applied).
  - `npm.cmd test` (`vitest run`) â†’ Exit `0` (**7 files, 20/20 tests passed**, including `tests/orders.test.ts` 4/4 for T09/T10/T11).
  - `npm.cmd run typecheck` (`tsc -b`) â†’ Exit `0`.
  - `npm.cmd run lint` (`oxlint`) â†’ Exit `0` (0 warnings, 0 errors across 46 files).
  - `npm.cmd run build` (`tsc -b && vite build`) â†’ Exit `0`; `dist/` check confirmed `SECRETS_IN_DIST=0` (no `.dev.vars*` or `.env*` in `dist/`).
- **Test IDs & evidence:**
  - `T09` (**Pass**): 2 lb Fudge (`2800`) + Central (`250`) = `3050`; pickup = `2800`; atomic `orders`/`items`/`events` rows written.
  - `T10` (**Pass**): Stale `expectedTotal` (`409`), past date (`422`), and unsupported area (`422`) rejected with `0` stored orders.
  - `T11` (**Pass**): Repeated `Idempotency-Key` returns `200` with identical `reference` & `trackingUrl` and `1` order row; conflicting payload returns `409`.
  - See `docs/TESTS.md` Results log.
- **Blockers & next exact task:**
  - **Blockers:** None.

### Handoff â€” Phase 07 (2026-12-16)

- **Date, phase, environment:** 2026-12-16, Phase 07 (`phases/07-tracking.md`), uncommitted workspace, Local Windows + Local D1 (`bakeflow-demo`, no remote resources modified).
- **Implemented in `app/`:**
  - `shared/orders.ts`: `ORDER_STATUSES`, `TERMINAL_ORDER_STATUSES`, `UpdateOrderStatusSchema`, `getAllowedOrderTransitions`, and owner/tracking DTOs.
  - `worker/db/orders.ts` & `worker/index.ts`:
    - `GET /api/owner/orders` (date & status filters), `GET /api/owner/orders/:id` (items snapshot + chronological events), and `PATCH /api/owner/orders/:id/status` (validates transitions, blocks terminal edits with `409`, writes atomic `events` row).
    - `GET /api/track` (reads `Authorization: Bearer <token>`, hashes with SHA-256, returns `Cache-Control: private, no-store` redacted timeline with `amountDue` and no customer PII).
  - `src/pages/OwnerOrdersPage.tsx`, `src/pages/TrackOrderPage.tsx`, `src/lib/api.ts`, `src/components/Layout.tsx`, `src/pages/DashboardPage.tsx`, `src/App.tsx`: `/dashboard/orders` and `/track` (reads `#token` fragment, refresh button, missing/invalid link states, manual WhatsApp contact link).
  - `tests/tracking.test.ts`: Automated **T12** and **T13** tests.
- **Commands & observed outputs:**
  - `npm.cmd test` (`vitest run`) â†’ Exit `0` (**8 files, 22/22 tests passed**, including `tests/tracking.test.ts` 2/2 for T12 & T13).
  - `npm.cmd run typecheck` (`tsc -b`) â†’ Exit `0`.
  - `npm.cmd run lint` (`oxlint`) â†’ Exit `0` (0 warnings, 0 errors across 49 files).
  - `npm.cmd run build` (`tsc -b && vite build`) â†’ Exit `0`.
- **Test IDs & evidence:**
  - `T12` (**Pass**): Editing product price (`2800` â†’ `3500`) after checkout leaves historical order item price at `2800`; `confirmed` â†’ `preparing` appends one chronological event; terminal `delivered` blocks further transitions (`409`); cross-owner read returns `404`.
  - `T13` (**Pass**): Missing/invalid tracking tokens return `401`/`404` with no private data; valid token returns `200` (`private, no-store`), `amountDue`, updated `preparing` event, and no customer PII (`guestName`/`phone`/`address` omitted). Student manually verified customer private tracking in browser using the full `/track#<token>` URL fragment.
  - See `docs/TESTS.md` Results log.
- **Blockers & next exact task:**
  - **Blockers:** None.

### Handoff â€” Phase 08 (2026-12-16)

- **Date, phase, environment:** 2026-12-16, Phase 08 (`phases/08-quotes.md`), uncommitted workspace, Local Windows + Local D1 (`bakeflow-demo`, no remote resources modified).
- **Implemented in `app/`:**
  - `migrations/0006_quotes.sql` applied locally: `requests`, `quotes`, and `order_quotes` (unique `quote_id` & `order_id` for single-conversion guarantee).
  - `shared/quotes.ts`, `worker/db/quotes.ts`, `worker/index.ts`:
    - `POST /api/stores/:slug/requests` (Pro/Premium only, `403` on Free, multipart brief + optional R2 `custom_request` photo, returns `/request#<token>`).
    - `GET /api/owner/requests`, `POST /api/owner/requests/:id/quote`, `PATCH /api/owner/requests/:id` (reject).
    - `GET /api/request` & `POST /api/request/decision` (bearer token from `#fragment`; atomic single conversion of quote into `orders` + `items` + `events` + `order_quotes` with `delivery_fee = 0` and inclusive total).
  - `src/pages/CustomRequestPage.tsx`, `src/pages/RequestTrackPage.tsx`, `src/pages/OwnerRequestsPage.tsx`, `src/components/StorefrontLayout.tsx`, `src/components/Layout.tsx`, `src/lib/api.ts`, `src/App.tsx`.
  - `tests/quotes.test.ts`: Automated **T14** and **T15** tests.
- **Commands & observed outputs:**
  - `npx.cmd wrangler d1 migrations apply bakeflow-demo --local` â†’ Exit `0` (`0006_quotes.sql` applied).
  - `npm.cmd test` (`vitest run`) â†’ Exit `0` (**9 files, 24/24 tests passed**, including `tests/quotes.test.ts` 2/2 for T14 & T15).
  - `npm.cmd run typecheck` (`tsc -b`) â†’ Exit `0`.
  - `npm.cmd run lint` (`oxlint`) â†’ Exit `0` (0 warnings, 0 errors across 55 files).
  - `npm.cmd run build` (`tsc -b && vite build`) â†’ Exit `0`.
- **Test IDs & evidence:**
  - `T14` (**Pass**): Free store (`sara-bakes`) rejects custom brief (`403` + UI disabled); Pro store (`cocoa-house`) accepts brief and owner quotes `5100` inclusive with `2550` advance.
  - `T15` (**Pass**): Parallel double-accept creates `1` order (`total: 5100, delivery_fee: 0, advance: 2550`) with identical `orderReference`; declined and expired quotes cannot convert (`409`).
  - **Manual browser verification (2026-12-16, `http://localhost:5173/`):** Pro custom request, Free plan restriction, quote creation/acceptance, repeated acceptance (no duplicate order), declined quote rejection, and expired quote rejection all verified; `Rs 5,100` amount due confirmed as expected until `Rs 2,550` advance is verified in Phase 09.
  - See `docs/TESTS.md` Results log.

### Handoff â€” Phase 09 (2026-12-17)

- **Date, phase, environment:** 2026-12-17, Phase 09 (`phases/09-payments.md`), uncommitted workspace, Local Windows + Local D1 (`bakeflow-demo`, no remote resources modified).
- **Implemented in `app/`:**
  - `migrations/0007_payments.sql` applied locally: `payments` table (`bank`, `jazzcash`, `easypaisa`, `cash`; `pending`, `verified`, `rejected`; `retry_hash` unique; composite FKs to `orders` and `media`).
  - `shared/payments.ts` & `shared/orders.ts`: Demo transfer instructions, `SubmitPaymentProofSchema`, `ReviewPaymentSchema`, `RecordCashPaymentSchema`, and `computeOrderPaymentState` (`unpaid` / `partial` / `paid`).
  - `worker/db/payments.ts`, `worker/db/orders.ts`, `worker/index.ts`:
    - `POST /api/track/proofs` (bearer token + `Idempotency-Key`, private R2 `payment_proof` upload, remaining-balance check).
    - `GET /api/owner/payments`, `PATCH /api/owner/payments/:id` (atomic conditional verify checking remaining balance, or reject), `POST /api/owner/orders/:id/cash`.
    - Enforced `verifiedPaid >= advance` before `confirmed`, `verifiedPaid >= total` before `delivered`, and blocked `cancelled` when `verifiedPaid > 0`.
  - `src/pages/TrackOrderPage.tsx`, `src/pages/OwnerOrdersPage.tsx`, `src/pages/OwnerPaymentsPage.tsx`, `src/lib/api.ts`, `src/components/Layout.tsx`, `src/App.tsx`.
  - `tests/payments.test.ts` (**T16**, **T17**) and `tests/tracking.test.ts` (updated T12 to record full cash before `delivered`).
- **Commands & observed outputs:**
  - `npx.cmd wrangler d1 migrations apply bakeflow-demo --local` â†’ Exit `0` (`0007_payments.sql` applied).
  - `npm.cmd test` (`vitest run`) â†’ Exit `0` (**10 files, 26/26 tests passed**, including `tests/payments.test.ts` 2/2 for T16 & T17).
  - `npm.cmd run typecheck` (`tsc -b`) â†’ Exit `0`.
  - `npm.cmd run lint` (`oxlint`) â†’ Exit `0` (0 warnings, 0 errors across 59 files).
  - `npm.cmd run build` (`tsc -b && vite build`) â†’ Exit `0`.
- **Test IDs & evidence:**
  - `T16` (**Pass**): Automated `tests/payments.test.ts` + manual browser verification (proof uploaded and remained `pending` with no financial effect; Cocoa House owner verified `Rs 2,550`; guest `/track#<token>` showed `Rs 2,550` verified paid, `Rs 2,550` due, and `PARTIAL` status; logged-out receipt access returned `UNAUTHORIZED`, Sara Bakes owner access returned `NOT_FOUND`). *Note: Rejected-proof re-upload and duplicate/over-limit verification were verified in automated tests only, not manually.*
  - `T17` (**Pass**): Automated `tests/payments.test.ts` + manual browser verification (owner recorded `Rs 2,550` cash; payment became `PAID` with `Rs 0` due; order moved through `CONFIRMED`, `PREPARING`, `READY`, and `DELIVERED`). *Note: Unpaid delivery blocking, extra cash blocking, and cancellation after verified payment were verified in automated/server checks only, not manually.*
  - See `docs/TESTS.md` Results log.
- **Blockers & next exact task:**
  - **Blockers:** None.

### Handoff â€” Phase 10 (2026-12-17)
- **What changed:**
  - `app/worker/db/reports.ts`: Added `getOwnerReports(db, bakery, now?)` querying delivered orders (`orders.status = 'delivered'`) and verified payments (`payments.status = 'verified'`) separately with `Asia/Karachi` date grouping, simulated plan labels, and Premium-only 7-day `dailyBreakdown`.
  - `app/worker/index.ts`: Mounted `GET /api/owner/reports` (`requireAuth`, `Cache-Control: no-store`).
  - `app/src/lib/api.ts`: Added `DailyReportPoint`, `OwnerReportData`, and `fetchOwnerReports()`.
  - `app/src/pages/OwnerReportsPage.tsx`, `app/src/App.tsx`, `app/src/components/Layout.tsx`, `app/src/index.css`: Added `/dashboard/reports` route, `Reports` nav link, and accessible CSS 7-day bar chart (`.bf-chart*`).
  - `app/tests/reports.test.ts`: Added automated tests for `T18` and `T19`.
- **Verification commands:**
  - `npm.cmd test` (`vitest run`): Exit `0` (**11 test files, 28/28 tests passed**, including `tests/reports.test.ts` 2/2).
  - `npm.cmd run typecheck` (`tsc -b`): Exit `0`.
  - `npm.cmd run lint` (`oxlint`): Exit `0` (0 warnings, 0 errors across 62 files).
  - `npm.cmd run build` (`tsc -b && vite build`): Exit `0`.
- **Test IDs & evidence:**
  - `T18` (**Pass**): Automated `tests/reports.test.ts` (`3050 + 5100 = 8150` delivered & verified collections in Cocoa, `0` in Sara, 7-day breakdown) + manual browser verification (`http://localhost:5173/dashboard/reports`): Cocoa House Premium reports initially showed `Rs 5,100` delivered sales and `Rs 5,100` verified collections; after creating and delivering a standard order for `Rs 3,200` (`2 lb fudge Rs 2,800 + Karachi delivery Rs 400`) and recording full cash payment of `Rs 3,200` before delivery, reports refreshed to `Rs 8,300` delivered sales and `Rs 8,300` verified collections with the Premium 7-day chart visible. Sara Bakes Free reports showed `Rs 0` sales and `Rs 0` collections with no Cocoa House data leakage. (*Note: Actual total is `Rs 8,300` rather than the handbook's `Rs 8,150` because the configured Karachi delivery fee is `Rs 400` instead of `Rs 250` â€” expected fixture/configuration difference, not a failure.*)
  - `T19` (**Pass**): Automated `tests/reports.test.ts` (downgrade Premium -> Free disables 7-day breakdown, suspend hides `/api/stores/cocoa-house` `404` while `/api/track` remains `200`, reinstate restores `200`) + manual browser verification (`http://localhost:5173/`): Admin downgraded Cocoa House from Premium to Free (existing records/reports remained available, Premium chart hidden, 6th active product blocked by Free plan limit, gallery upload blocked on Free); suspended Cocoa House public storefront returned unavailable/hidden message; fresh guest order `BF-CZWSHZ` (`Rs 3,200`, COD, pending/unpaid) remained accessible and refreshable on its private tracking page with order details, payment status, amount due, and timeline (no owner/admin controls); Admin reinstated Cocoa House and public storefront became accessible again.
  - See `docs/TESTS.md` Results log.
- **Blockers & next exact task:**
  - **Blockers:** None.
  - **Next exact task:** Commit Phase 10 when ready, then start Phase 11 (`phases/11-hardening-and-deploy.md`).

### Handoff â€” Phase 11 (2026-12-17)
- **What changed:**
  - `app/tests/helpers/mock-d1.ts`: Added `BEGIN` / `COMMIT` / `ROLLBACK` transaction wrapping to `batch()` so failed batches roll back atomically like D1.
  - `app/tests/integration.test.ts`: Added **T20** integration test applying fresh local migrations and verifying a failed checkout batch leaves `0` orphan rows in `orders`, `items`, and `events`.
  - `app/package.json`: Added `"test:integration": "vitest run tests/integration.test.ts"`.
- **Verification commands:**
  - `npm.cmd run typecheck` (`tsc -b`): Exit `0`.
  - `npm.cmd test` (`vitest run`): Exit `0` (**12 test files, 29/29 tests passed**, including `tests/integration.test.ts` 1/1).
  - `npm.cmd run test:integration`: Exit `0` (`tests/integration.test.ts` 1/1).
  - `npm.cmd run lint` (`oxlint`): Exit `0` (0 warnings, 0 errors across 63 files).
  - `npm.cmd run build` (`tsc -b && vite build`): Exit `0`.
- **Test IDs & evidence:**
  - `T20` (**Pass**): Automated `tests/integration.test.ts` (fresh migrations applied, failed checkout batch returns `500` and leaves `0` orphan rows in `orders`, `items`, and `events`).
  - **Manual browser verification (2026-12-17, `http://localhost:5173/`):**
    - Cocoa House storefront (after reinstatement) and Sara Bakes storefront: **Pass**.
    - Sara Bakes reports tenant isolation: **Pass** (`Rs 0` delivered sales, `Rs 0` verified collections, `2` active orders; no Cocoa House data).
    - Responsive checks at `360px` and `1280px` + keyboard Tab navigation and visible focus: **Pass**.
    - Payments empty state and Custom Requests empty state: **Pass**.
    - Offline API request & online recovery: Browser displayed `"Failed to fetch"` while offline, and Reports loaded successfully again when back online. (*Limitation: a custom in-app offline error message was not verified.*)
  - See `docs/TESTS.md` Results log.
- **Blockers & next exact task:**
  - **Blockers:** None.
  - **Next exact task:** Commit Phase 11 when ready, then proceed to Phase 12 (`phases/12-release.md`).

### Handoff â€” Phase 12 (2026-12-17)
- **Date, phase, environment:** 2026-12-17, Phase 12 (`phases/12-release.md`), uncommitted workspace, Local Windows (local preflight & release deliverables only; no remote deployment).
- **Local release deliverables added:**
  - `docs/USER_GUIDE.md`: Owner & Admin user guide.
  - `docs/DIAGRAMS.md`: Updated system architecture and order/payment/tracking Mermaid diagrams.
  - `docs/AI_LOG.md`: Phase 01â€“12 AI use and human verification log.
  - `docs/VIVA_SCRIPT.md`: Viva presentation script covering architecture, features, security, testing, limitations, and deployment status.
- **Commands & observed outputs:**
  - `npx.cmd wrangler deploy --dry-run`: Exit `0` (`Total Upload: 1710.64 KiB / gzip: 371.19 KiB`, bindings `env.DB (bakeflow-demo)` and `env.MEDIA (bakeflow-demo-media)`).
- **Test IDs & evidence:**
  - `T21` (**Unrun**): Remote deployment and hosted URL verification (`T21`) remain pending until an explicit publish request.
  - See `docs/TESTS.md` Results log.
- **Blockers & next exact task:**
  - **Blockers:** Remote deployment not yet requested.
  - **Next exact task:** Explicitly request remote deployment when ready to run `T21`, or keep local backup demo for viva.

