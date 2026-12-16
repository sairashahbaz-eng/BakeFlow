# Acceptance tests and evidence

Use a disposable local database. Sara Bakes (sara-bakes, Free) and Cocoa House (cocoa-house, Premium for final reporting) each have a different owner. Use a third admin account. Seed Cocoa’s 2 lb Fudge at PKR 2,800 and Central delivery at 250. Choose tomorrow in Karachi for all valid cases. Use only demo contact details and sample photos. Keep only two delivered orders in the reporting fixture. Run other cases on separate data.

| ID | Action | Expected observation |
|---|---|---|
| T01 | Start app, reload /login and fetch /api/health | Page loads and API returns JSON 200. Unknown API returns 404. |
| T02 | Sign in, refresh, sign out, try admin as owner | Session persists until logout. Admin access denied. |
| T03 | Submit a duplicate slug, publish pending, approve and publish | 409 duplicate. Hidden until approved and published. |
| T04 | Use Sara session for Cocoa owner data and edit | No Cocoa data returned or changed. |
| T05 | Create five active Free products, attempt a sixth and reactivation | Limit enforced both times. Archive one to free a place. |
| T06 | Upload valid photo, invalid bytes, oversized file and foreign media ID | Only valid owned photo attaches. |
| T07 | Change accent, weight and shop then return | Correct theme, price and separate cart restored. |
| T08 | Use keyboard and phone width then desktop | No trapped focus or horizontal overflow. |
| T09 | Order one Fudge to Central then preview pickup | Delivery 3050. Pickup 2800. |
| T10 | Submit stale price, past date and unsupported area | Clear rejection with no stored order. |
| T11 | Repeat same checkout key, then reuse with different payload | One order. Conflicting payload rejected. |
| T12 | Edit menu after checkout and move confirmed to preparing | Order keeps original price and timeline adds one event. |
| T13 | Try invalid tracking credential, then valid link | No private data on invalid. Valid shows scoped timeline. |
| T14 | Submit custom brief on Free then Pro, quote 5100 with 2550 deposit | Free blocked. Pro customer sees correct inclusive price. |
| T15 | Accept twice in parallel. Separately decline and expire quotes | Exactly one linked order. Declined and expired cannot convert. |
| T16 | Upload proof, reject, upload again and verify 2550 once | Due remains 5100 until verification then 2550. |
| T17 | Attempt unpaid delivery then collect remaining cash and complete | First blocked. Verified total 5100. Extra payment blocked. |
| T18 | Complete both orders in Cocoa, check dashboard | 3050 + 5100 = 8150 delivered. Sara zero. |
| T19 | Downgrade and suspend then reinstate | History retained. New restricted work blocked. Public visibility follows rules. |
| T20 | Fresh local migrations then simulate a failed batch in a test fixture | No orphan order. Build and regression suite pass. |
| T21 | Hosted URL, reload nested route, upload demo photo and track order | Remote API, D1 and R2 work. No private uploads exposed publicly. |

## Results log

All checks begin unrun. Add one row per execution. Use Pass, Fail, Blocked or Unrun. Attach redacted evidence only.

| Date | Build | Environment | ID | Actual result | Status | Evidence or issue |
|---|---|---|---|---|---|---|
| 2026-12-15 | Phase 01 (`vite build` exit 0) | Local Windows (`Node v26.15.0`) | T01 | `tsc -b`, `oxlint`, `vite build`, and Vitest (`6/6` in `tests/worker.test.ts` & `tests/plans.test.ts`) pass. Live `npm run dev` & `wrangler dev` exit 1 (`Error: write EOF`) because `workerd.exe` exits `-1073741515` (missing `C:\Windows\System32\vcruntime140_1.dll`). | Blocked | Earlier agent run before local VC++ runtime fix; see reconciled pass row below. |
| 2026-12-15 | Phase 01 (`vite build` exit 0) | Local Windows (`http://localhost:5173/`) | T01 | Earlier `workerd.exe` / `vcruntime140_1.dll` blocker resolved locally. Student manually verified: home renders at `http://localhost:5173/`, `/login` reloads cleanly, `/api/health` returns JSON with `"ok": true`, and `/api/unknown` returns JSON 404 with `NOT_FOUND`. | Pass | Student manual browser verification at `http://localhost:5173/` + automated Vitest (`6/6`) and `vite build` (exit 0). |
| 2026-12-15 | Phase 02 (`vite build` exit 0) | Local Windows (`http://localhost:5173/`, local D1 `bakeflow-demo`) | T02 | `tests/auth.test.ts` (3/3) + live HTTP/D1 checks pass: owner signup ignores injected role, login persists across repeated `/api/me` and `/api/owner/dashboard` calls (`200`), owner gets `403` on `/api/admin/summary`, sign-out revokes access (`401`), and separately provisioned `admins` user gets `200` on `/api/admin/summary` (`usersCount: 3, adminsCount: 1, bakeriesCount: 0`). | Pass | `npm.cmd test` (`9/9`), `tsc -b` (0), `oxlint` (0), `vite build` (0), live `http://localhost:5173/` D1 checks. |
| 2026-12-16 | Phase 03 (`vite build` exit 0) | Local Windows (`http://localhost:5173/`, local D1 `bakeflow-demo`) | T03 | Manual + automated verification pass: `sara-bakes` registered, approved, published, verified on storefront, then suspended (`GET /api/stores/sara-bakes` returned `404` and excluded from `GET /api/stores`); `cocoa-house` approved (`premium`), published, and visible in `/api/stores`. Duplicate slug `sara-bakes` on `POST /api/bakery` returned `409 DUPLICATE_SLUG` (and `409 ALREADY_EXISTS` from Cocoa Owner already owning `cocoa-house`) with existing D1 `bakeries` unchanged. | Pass | `tests/stores.test.ts` (`3/3`), `npm.cmd test` (`12/12`), `tsc -b` (0), `oxlint` (0), `vite build` (0), student manual verification + live `http://localhost:5173/` checks. |
| 2026-12-16 | Phase 03 (`vite build` exit 0) | Local Windows (`http://localhost:5173/`, local D1 `bakeflow-demo`) | T04 | Manual + automated verification pass: `Sara Bakes` and `Cocoa House` created under separate owner accounts; Sara Owner session sees only `Sara Bakes` and not `Cocoa House`. Vitest strict cross-owner test confirms `PATCH /api/owner/store` rejects foreign IDs (`422`) and only updates the session owner's bakery. | Pass | `tests/stores.test.ts` (`3/3`), `npm.cmd test` (`12/12`), student manual verification at `http://localhost:5173/`. |
| 2026-12-16 | Phase 04 (`vite build` exit 0) | Local Windows (in-memory D1 + R2 shim) | T05 | `tests/catalog.test.ts`: Free plan allows 5 active products (`201`), rejects 6th active product (`403 PLAN_LIMIT_REACHED`), allows replacement after archiving one (`200` + `201`), and rejects reactivating the archived product while at 5/5 (`403 PLAN_LIMIT_REACHED`). | Pass | `tests/catalog.test.ts`, `npm.cmd test` (`14/14`), `tsc -b` (0), `oxlint` (0), `vite build` (0). |
| 2026-12-16 | Phase 04 (`vite build` exit 0) | Local Windows (in-memory D1 + R2 shim) | T06 | `tests/catalog.test.ts`: Accepts valid JPEG, PNG, and WebP uploads (`201`); rejects invalid file signature (`422 INVALID_FILE_SIGNATURE`), >3 MiB file (`413 FILE_TOO_LARGE`), and attaching another bakery's media ID (`404`). | Pass | `tests/catalog.test.ts`, `npm.cmd test` (`14/14`), `tsc -b` (0), `oxlint` (0), `vite build` (0). |
| 2026-12-16 | Phase 05 (`vite build` exit 0) | Local Windows (`http://localhost:5173/`) | T07 | Manual + automated (`tests/cart.test.ts` 2/2) partial verification: Sara Bakes displayed 5 published cakes; Cocoa House loaded empty-menu state. Added 1 Oreo Cake (special) to Sara Bakes cart (1 item, Rs 2,000); persisted after refresh; Cocoa House cart stayed empty (0 items, Rs 0). Product detail showed weight, price, quantity, and Add to Cart, but tested products had only 1 weight option so switching between different weights to verify price change remains unverified. | Unrun | Per-shop cart & refresh persistence verified; multi-weight price change unverified (single-weight demo products). |
| 2026-12-16 | Phase 05 (`vite build` exit 0) | Local Windows (`http://localhost:5173/`, 360px & 1280px) | T08 | Manual verification pass: keyboard Tab navigation moved sequentially through page controls and links; both storefronts checked at 360px and 1280px with correct layouts and no visible horizontal overflow. (No screenshots saved.) | Pass | User manual browser verification at 360px & 1280px + keyboard Tab check. |
| 2026-12-16 | Phase 06 (`vite build` exit 0) | Local Windows (in-memory D1 + R2 shim) | T09 | `tests/orders.test.ts`: 2 lb Fudge (`2800`) + Central delivery (`250`) = `3050` (`201`, `status: "pending"`); pickup = `2800` (`deliveryFee: 0`). Atomic `orders`, `items`, and `events` rows written. | Pass | `tests/orders.test.ts`, `npm.cmd test` (`20/20`), `tsc -b` (0), `oxlint` (0), `vite build` (0). |
| 2026-12-16 | Phase 06 (`vite build` exit 0) | Local Windows (in-memory D1 + R2 shim) | T10 | `tests/orders.test.ts`: Stale `expectedTotal` (`409`), past date (`422`), and unsupported `areaId` (`422`) rejected with `0` stored orders. | Pass | `tests/orders.test.ts`, `npm.cmd test` (`20/20`). |
| 2026-12-16 | Phase 06 (`vite build` exit 0) | Local Windows (in-memory D1 + R2 shim) | T11 | `tests/orders.test.ts`: Repeated `Idempotency-Key` with same payload returns `200` with identical `reference` & `trackingUrl` (`1` order row); conflicting payload under same key returns `409`. | Pass | `tests/orders.test.ts`, `npm.cmd test` (`20/20`). |

For a defect record exact inputs, expected result, observed result, minimal fix, regression test and retest. Use fixtures to test handlers and a real local Worker integration for D1 behavior.
