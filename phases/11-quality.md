# 11 • Integration tests and accessibility

Weeks 12. Start after Reports and simulated subscriptions. Read docs/SCOPE.md and docs/ARCHITECTURE.md. Use docs/API.md, DATABASE.md and UI.md in docs/ as contracts.

## Skills

phase-guide, storefront-ui, tenant-data, bakery-orders, media-cloud, verify-demo

## Implementation order

1. Freeze features. Rehearse from clean local setup with a separate test database. Verify fresh migrations, upgrade path, deterministic fixtures and documented startup.

2. Run every test in docs/TESTS.md except remote-only checks. Fix blockers before visual extras. Cover pickup, duplicate input, expiry and tenant isolation.

3. Check 360 and 1280 px layouts, focus, labels, empty data and network retries. Remove temporary placeholders and private logs.

4. Run npm run typecheck, npm test, npm run test:integration and npm run build. Prepare evidence and a concise known-issues list.

## Check

Every local core test has evidence or a named blocker. No unresolved money or isolation failures before deployment.

Use [test cases](../docs/TESTS.md) T01–T20. Record observed behavior, screenshots or terminal output, and any missing dependency. If blocked, retain completed changes and use the repair prompt. Never mark an unrun test passed.

## Paste into Antigravity

~~~text
Read AGENTS.md, PROGRESS.md and phases/11-quality.md. Use phase-guide, storefront-ui, tenant-data, bakery-orders, media-cloud, verify-demo. Check the previous milestone first. Implement only Phase 11 in app/ and update related documentation. Stay local. Run the applicable checks (T01–T20), report actual results and explain in simple Roman Urdu how I can verify: Every local core test has evidence or a named blocker. No unresolved money or isolation failures before deployment. Update PROGRESS.md, then stop.
~~~
