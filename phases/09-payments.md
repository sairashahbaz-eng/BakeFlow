# 09 • Manual receipts and deposits

Weeks 10. Start after Custom request and quote conversion. Read docs/SCOPE.md and docs/ARCHITECTURE.md. Use docs/API.md, DATABASE.md and UI.md in docs/ as contracts.

## Skills

phase-guide, storefront-ui, tenant-data, bakery-orders, media-cloud, verify-demo

## Implementation order

1. Create payment records, scoped proof uploads and owner review. Offer bank, JazzCash or Easypaisa as demo transfer labels. Display fictional instructions only.

2. Validate proof purpose, ownership, amount and remaining balance. Reject duplicate or over-limit verification. Keep rejected entries for history.

3. Block confirmation until any required advance is verified. Allow owner-recorded cash for COD and balances. Complete pickup and delivery only when fully paid.

4. Show payment status separately from fulfillment. Verify private attachments, payment totals and failed actions.

## Check

A photo alone leaves Rs 5,100 due. Verification of Rs 2,550 leaves Rs 2,550. Cash balance allows completion.

Use [test cases](../docs/TESTS.md) T16,T17. Record observed behavior, screenshots or terminal output, and any missing dependency. If blocked, retain completed changes and use the repair prompt. Never mark an unrun test passed.

## Paste into Antigravity

~~~text
Read AGENTS.md, PROGRESS.md and phases/09-payments.md. Use phase-guide, storefront-ui, tenant-data, bakery-orders, media-cloud, verify-demo. Check the previous milestone first. Implement only Phase 09 in app/ and update related documentation. Stay local. Run the applicable checks (T16,T17), report actual results and explain in simple Roman Urdu how I can verify: A photo alone leaves Rs 5,100 due. Verification of Rs 2,550 leaves Rs 2,550. Cash balance allows completion. Update PROGRESS.md, then stop.
~~~
