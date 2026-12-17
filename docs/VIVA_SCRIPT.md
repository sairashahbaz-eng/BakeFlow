# BakeFlow Viva Presentation Script

1. **Introduction & Architecture (1 min):**
   - BakeFlow is a multi-tenant bakery storefront and order management platform built with **React + TypeScript** (Vite), **Hono** on **Cloudflare Workers**, **Cloudflare D1** (SQLite), **Cloudflare R2** (private media/proofs), and **Better Auth**.
2. **Core Features & Tenant Isolation (2 min):**
   - **Two independent stores:** `sara-bakes` (Free, 5-product cap) and `cocoa-house` (Premium, custom requests, gallery, 7-day reports).
   - **Two order paths:** Standard storefront checkout (`T09–T11`) with `Idempotency-Key` retry safety, and custom cake quote conversion (`T14–T15`) with single-conversion DB constraints.
   - **Owner & Admin:** Strict server-side `bakery_id` scoping (`T04`) and separate `admins` table (`T02`).
3. **Security & Financial Integrity (1.5 min):**
   - Private tracking (`/track#<token>`) uses URL fragments + `Authorization: Bearer` + `Cache-Control: private, no-store` (`T13`), keeping tokens out of server logs/URLs.
   - R2 uploads validate magic-byte signatures (JPEG/PNG/WebP) and 3 MiB max size (`T06`).
   - Payments separate `pending`/`rejected` proofs from `verified` money (`T16`), block unpaid delivery (`T17`), and prevent double counting in `Asia/Karachi` reports (`T18`).
4. **Testing, Limitations & Deployment Status (1.5 min):**
   - **Automated:** `29/29` Vitest tests pass (`12` files, including `T20` atomic batch rollback), `tsc -b` (`0`), `oxlint` (`0`), `vite build` (`0`).
   - **Limitations:** Offline mode surfaces browser `"Failed to fetch"` rather than a custom offline banner; remote Cloudflare deployment and `T21` are **pending** explicit publish (local `wrangler deploy --dry-run` passed `0`).
