# 07 • Owner queue and private tracking

Weeks 8. Start after Guest cart and checkout. Read docs/SCOPE.md and docs/ARCHITECTURE.md. Use docs/API.md, DATABASE.md and UI.md in docs/ as contracts.

## Skills

phase-guide, storefront-ui, tenant-data, bakery-orders, verify-demo

## Implementation order

1. Build owner order list with date and status filters, item snapshots and detail view. Add server checks for allowed transitions and history entries.

2. Implement fragment-based private tracking with bearer API and redacted timeline. Show amount due and pickup or delivery state. Use private/no-store responses.

3. Add refresh, missing link state and manual contact action. Prevent transitions after terminal status. Until Phase 09 use verified local test fixtures for completion tests, never a production bypass.

4. Test that changed product prices do not alter historical orders.

## Check

Owner moves confirmed to preparing. A tracking refresh displays the event. A link for a different purpose fails.

Use [test cases](../docs/TESTS.md) T12,T13. Record observed behavior, screenshots or terminal output, and any missing dependency. If blocked, retain completed changes and use the repair prompt. Never mark an unrun test passed.

## Paste into Antigravity

~~~text
Read AGENTS.md, PROGRESS.md and phases/07-tracking.md. Use phase-guide, storefront-ui, tenant-data, bakery-orders, verify-demo. Check the previous milestone first. Implement only Phase 07 in app/ and update related documentation. Stay local. Run the applicable checks (T12,T13), report actual results and explain in simple Roman Urdu how I can verify: Owner moves confirmed to preparing. A tracking refresh displays the event. A link for a different purpose fails. Update PROGRESS.md, then stop.
~~~
