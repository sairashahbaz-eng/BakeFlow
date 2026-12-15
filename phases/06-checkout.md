# 06 • Guest cart and checkout

Weeks 7. Start after Customer storefront and themes. Read docs/SCOPE.md and docs/ARCHITECTURE.md. Use docs/API.md, DATABASE.md and UI.md in docs/ as contracts.

## Skills

phase-guide, storefront-ui, tenant-data, bakery-orders, verify-demo

## Implementation order

1. Migrate orders, items and history. Build controlled delivery fields, pickup, Pakistani phone input, date and slot using SCOPE.md. Add COD and manual transfer selection.

2. Implement a pure calculation function and unit tests. Resolve variants and area in the correct shop. Reject stale availability and recompute totals on the server.

3. Implement retry-safe atomic checkout using DATABASE.md. Display the private tracking link returned by the server. Clear only the successful shop cart.

4. Build order summary and confirmation with copy-link and retry behavior. Define a local integration test script using isolated fixtures.

## Check

One two-pound cake plus Central costs Rs 3,050. Repeat submit creates one record. Invalid date or area creates none.

Use [test cases](../docs/TESTS.md) T09,T10,T11. Record observed behavior, screenshots or terminal output, and any missing dependency. If blocked, retain completed changes and use the repair prompt. Never mark an unrun test passed.

## Paste into Antigravity

~~~text
Read AGENTS.md, PROGRESS.md and phases/06-checkout.md. Use phase-guide, storefront-ui, tenant-data, bakery-orders, verify-demo. Check the previous milestone first. Implement only Phase 06 in app/ and update related documentation. Stay local. Run the applicable checks (T09,T10,T11), report actual results and explain in simple Roman Urdu how I can verify: One two-pound cake plus Central costs Rs 3,050. Repeat submit creates one record. Invalid date or area creates none. Update PROGRESS.md, then stop.
~~~
