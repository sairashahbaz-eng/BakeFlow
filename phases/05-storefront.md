# 05 • Customer storefront and themes

Weeks 6. Start after Menu, delivery areas and media. Read docs/SCOPE.md and docs/ARCHITECTURE.md. Use docs/API.md, DATABASE.md and UI.md in docs/ as contracts.

## Skills

phase-guide, storefront-ui, tenant-data, verify-demo

## Implementation order

1. Create reusable header, category filters, product grid and detail route. Query by slug. Add loading, empty and unavailable states.

2. Bind branding settings, FAQ, about and WhatsApp click-to-chat. Add gallery for enabled plans. Show available weights and update price on selection.

3. Create per-shop localStorage cart utilities and quantity controls. Never persist contact or payment data there. Link only to implemented actions.

4. Check both store themes on narrow and desktop screens. Capture mobile screenshots and rehearse the midterm demo.

## Check

Each store has its own menu and cart after refresh. The weight selector changes the price. Keyboard and phone navigation work.

Use [test cases](../docs/TESTS.md) T07,T08. Record observed behavior, screenshots or terminal output, and any missing dependency. If blocked, retain completed changes and use the repair prompt. Never mark an unrun test passed.

## Paste into Antigravity

~~~text
Read AGENTS.md, PROGRESS.md and phases/05-storefront.md. Use phase-guide, storefront-ui, tenant-data, verify-demo. Check the previous milestone first. Implement only Phase 05 in app/ and update related documentation. Stay local. Run the applicable checks (T07,T08), report actual results and explain in simple Roman Urdu how I can verify: Each store has its own menu and cart after refresh. The weight selector changes the price. Keyboard and phone navigation work. Update PROGRESS.md, then stop.
~~~
