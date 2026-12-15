# 08 • Custom request and quote conversion

Weeks 9. Start after Owner queue and private tracking. Read docs/SCOPE.md and docs/ARCHITECTURE.md. Use docs/API.md, DATABASE.md and UI.md in docs/ as contracts.

## Skills

phase-guide, storefront-ui, tenant-data, bakery-orders, media-cloud, verify-demo

## Implementation order

1. Enable Pro for Cocoa House. Build the design brief form and multipart private upload. Issue a request link and let guests copy it.

2. Add request, quote and conversion tables. Show request detail, photo, required day and owner quote editor. Require an inclusive total, advance and expiry.

3. Build private quote review, decline and accept actions. Recheck date and expiry. Acceptance creates one pending order with one inclusive snapshot and a tracking link.

4. Test concurrent acceptance, expiry, decline and Free restrictions. Show the owner how to share a public reference without leaking private credentials.

## Check

Rs 5,100 stays Rs 5,100 after conversion. The second acceptance cannot create another order.

Use [test cases](../docs/TESTS.md) T14,T15. Record observed behavior, screenshots or terminal output, and any missing dependency. If blocked, retain completed changes and use the repair prompt. Never mark an unrun test passed.

## Paste into Antigravity

~~~text
Read AGENTS.md, PROGRESS.md and phases/08-quotes.md. Use phase-guide, storefront-ui, tenant-data, bakery-orders, media-cloud, verify-demo. Check the previous milestone first. Implement only Phase 08 in app/ and update related documentation. Stay local. Run the applicable checks (T14,T15), report actual results and explain in simple Roman Urdu how I can verify: Rs 5,100 stays Rs 5,100 after conversion. The second acceptance cannot create another order. Update PROGRESS.md, then stop.
~~~
