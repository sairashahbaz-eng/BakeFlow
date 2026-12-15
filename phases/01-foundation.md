# 01 • Local React and Worker setup

Weeks 1–2. Start with START-HERE.md. Read docs/SCOPE.md and docs/ARCHITECTURE.md. Use docs/API.md, DATABASE.md and UI.md in docs/ as contracts.

## Skills

phase-guide, storefront-ui, media-cloud, verify-demo

## Implementation order

1. Read scope and draw the landing, shop and dashboard navigation. Initialize Git at the kit root if needed. Ignore secret files and build outputs before scaffolding.

2. From the root run npm create cloudflare@latest -- app --framework=react once. Select TypeScript, a Worker API and no deployment or nested Git. If app already exists inspect it and adapt safely.

3. Inside app install hono, react-router-dom and zod, then vitest as a dev dependency. Keep Vite Cloudflare plugin. Set up dev, typecheck, test, build and deploy scripts. Configure SPA fallback while preserving JSON /api/* errors.

4. Build an original landing page with an honest plan comparison and routes for login, registration and a demo list. Mount GET /api/health in worker/index.ts. Add a route test.

5. Record installed versions and local URL. Confirm clean build and correct Git root.

## Check

Home renders at the printed URL. Reload /login and read JSON at /api/health. Unknown API paths return JSON 404.

Use [test cases](../docs/TESTS.md) T01. Record observed behavior, screenshots or terminal output, and any missing dependency. If blocked, retain completed changes and use the repair prompt. Never mark an unrun test passed.

## Paste into Antigravity

~~~text
Read AGENTS.md, PROGRESS.md and phases/01-foundation.md. Use phase-guide, storefront-ui, media-cloud, verify-demo. Implement only Phase 01 in app/ and update related documentation. Stay local. Run the applicable checks (T01), report actual results and explain in simple Roman Urdu how I can verify: Home renders at the printed URL. Reload /login and read JSON at /api/health. Unknown API paths return JSON 404. Update PROGRESS.md, then stop.
~~~
