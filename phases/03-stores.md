# 03 • Onboarding and approval

Weeks 4. Start after Local D1 and owner authentication. Read docs/SCOPE.md and docs/ARCHITECTURE.md. Use docs/API.md, DATABASE.md and UI.md in docs/ as contracts.

## Skills

phase-guide, storefront-ui, tenant-data, verify-demo

## Implementation order

1. Create bakeries and constraints. Build /setup with name, city, phone, slug preview, accent and about. Normalize lower-case slugs, allow letters, digits and internal hyphens, maximum 40 characters.

2. Create /api/bakery and scoped /owner/store under /api. Reject duplicates and second shops. Freeze slug after creation.

3. Build admin listing, approve, reject, suspend and reinstate. Owner sees pending or rejected state and can resubmit. Implement publication independently.

4. Publish empty demo stores Sara Bakes and Cocoa House using distinct sessions. Show real data on /store/:slug. Verify cross-owner isolation and hidden unpublished shops.

## Check

A duplicate slug gives 409. An approved owner publishes only their store. Suspension removes it from public browsing.

Use [test cases](../docs/TESTS.md) T03,T04. Record observed behavior, screenshots or terminal output, and any missing dependency. If blocked, retain completed changes and use the repair prompt. Never mark an unrun test passed.

## Paste into Antigravity

~~~text
Read AGENTS.md, PROGRESS.md and phases/03-stores.md. Use phase-guide, storefront-ui, tenant-data, verify-demo. Check the previous milestone first. Implement only Phase 03 in app/ and update related documentation. Stay local. Run the applicable checks (T03,T04), report actual results and explain in simple Roman Urdu how I can verify: A duplicate slug gives 409. An approved owner publishes only their store. Suspension removes it from public browsing. Update PROGRESS.md, then stop.
~~~
