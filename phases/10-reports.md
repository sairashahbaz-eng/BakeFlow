# 10 • Reports and simulated subscriptions

Weeks 11. Start after Manual receipts and deposits. Read docs/SCOPE.md and docs/ARCHITECTURE.md. Use docs/API.md, DATABASE.md and UI.md in docs/ as contracts.

## Skills

phase-guide, storefront-ui, tenant-data, bakery-orders, verify-demo

## Implementation order

1. Build date-based counts and sums scoped by owner. Use delivered_at in Karachi time for sales, payment verification time for collections. Avoid joining multiple items and payments into inflated totals.

2. Finish platform summary, store search, plan and suspension confirmation. Label plans simulated. Add a simple CSS seven-day bar chart with accessible values for Premium.

3. Test downgrade preservation, gallery gating, direct API plan checks and existing work after downgrade. Exclude rejected and cancelled orders from delivered sales.

4. Reconcile two known orders. Record metrics and empty states.

## Check

Cocoa House shows Rs 8,150 delivered sales after completing both fixtures. Sara shows zero. No double counting.

Use [test cases](../docs/TESTS.md) T18,T19. Record observed behavior, screenshots or terminal output, and any missing dependency. If blocked, retain completed changes and use the repair prompt. Never mark an unrun test passed.

## Paste into Antigravity

~~~text
Read AGENTS.md, PROGRESS.md and phases/10-reports.md. Use phase-guide, storefront-ui, tenant-data, bakery-orders, verify-demo. Check the previous milestone first. Implement only Phase 10 in app/ and update related documentation. Stay local. Run the applicable checks (T18,T19), report actual results and explain in simple Roman Urdu how I can verify: Cocoa House shows Rs 8,150 delivered sales after completing both fixtures. Sara shows zero. No double counting. Update PROGRESS.md, then stop.
~~~
