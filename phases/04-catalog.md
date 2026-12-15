# 04 • Menu, delivery areas and media

Weeks 5. Start after Onboarding and approval. Read docs/SCOPE.md and docs/ARCHITECTURE.md. Use docs/API.md, DATABASE.md and UI.md in docs/ as contracts.

## Skills

phase-guide, storefront-ui, tenant-data, media-cloud, verify-demo

## Implementation order

1. Add catalog, media and area migrations. Define plan limits centrally from SCOPE.md. Create an admin plan action now so Pro features can be tested later.

2. Build category, variant, area and product editors with archive and availability controls. Enforce positive prices and active-product caps in writes, including reactivation.

3. Bind local R2 MEDIA. Accept JPEG, PNG or WebP up to 3 MiB. Check file signatures, size and allowed purpose. Generate unique keys. Never expose the bucket directly.

4. Handle profile logo, banner and product uploads. Create reusable authorized file handlers and cleanup logic. Seed two shops and pricing from TESTS.md.

## Check

Photo loads after refresh. Invalid file fails. Owner cannot attach another shop’s media. Sixth Free active product fails.

Use [test cases](../docs/TESTS.md) T05,T06. Record observed behavior, screenshots or terminal output, and any missing dependency. If blocked, retain completed changes and use the repair prompt. Never mark an unrun test passed.

## Paste into Antigravity

~~~text
Read AGENTS.md, PROGRESS.md and phases/04-catalog.md. Use phase-guide, storefront-ui, tenant-data, media-cloud, verify-demo. Check the previous milestone first. Implement only Phase 04 in app/ and update related documentation. Stay local. Run the applicable checks (T05,T06), report actual results and explain in simple Roman Urdu how I can verify: Photo loads after refresh. Invalid file fails. Owner cannot attach another shop’s media. Sixth Free active product fails. Update PROGRESS.md, then stop.
~~~
