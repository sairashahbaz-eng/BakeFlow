# Antigravity prompt library

Use one block at a time. Start in the kit root. Keep the same project open.

## [01 Local React and Worker setup](phases/01-foundation.md)

~~~text
Read AGENTS.md, PROGRESS.md and phases/01-foundation.md. Use phase-guide, storefront-ui, media-cloud, verify-demo. Implement only Phase 01 in app/ and update related documentation. Stay local. Run the applicable checks (T01), report actual results and explain in simple Roman Urdu how I can verify: Home renders at the printed URL. Reload /login and read JSON at /api/health. Unknown API paths return JSON 404. Update PROGRESS.md, then stop.
~~~

## [02 Local D1 and owner authentication](phases/02-identity.md)

~~~text
Read AGENTS.md, PROGRESS.md and phases/02-identity.md. Use phase-guide, tenant-data, media-cloud, verify-demo. Check the previous milestone first. Implement only Phase 02 in app/ and update related documentation. Stay local. Run the applicable checks (T02), report actual results and explain in simple Roman Urdu how I can verify: Refresh preserves login. Logout removes access. A normal owner cannot open the admin data. No public role selector. Update PROGRESS.md, then stop.
~~~

## [03 Onboarding and approval](phases/03-stores.md)

~~~text
Read AGENTS.md, PROGRESS.md and phases/03-stores.md. Use phase-guide, storefront-ui, tenant-data, verify-demo. Check the previous milestone first. Implement only Phase 03 in app/ and update related documentation. Stay local. Run the applicable checks (T03,T04), report actual results and explain in simple Roman Urdu how I can verify: A duplicate slug gives 409. An approved owner publishes only their store. Suspension removes it from public browsing. Update PROGRESS.md, then stop.
~~~

## [04 Menu, delivery areas and media](phases/04-catalog.md)

~~~text
Read AGENTS.md, PROGRESS.md and phases/04-catalog.md. Use phase-guide, storefront-ui, tenant-data, media-cloud, verify-demo. Check the previous milestone first. Implement only Phase 04 in app/ and update related documentation. Stay local. Run the applicable checks (T05,T06), report actual results and explain in simple Roman Urdu how I can verify: Photo loads after refresh. Invalid file fails. Owner cannot attach another shop’s media. Sixth Free active product fails. Update PROGRESS.md, then stop.
~~~

## [05 Customer storefront and themes](phases/05-storefront.md)

~~~text
Read AGENTS.md, PROGRESS.md and phases/05-storefront.md. Use phase-guide, storefront-ui, tenant-data, verify-demo. Check the previous milestone first. Implement only Phase 05 in app/ and update related documentation. Stay local. Run the applicable checks (T07,T08), report actual results and explain in simple Roman Urdu how I can verify: Each store has its own menu and cart after refresh. The weight selector changes the price. Keyboard and phone navigation work. Update PROGRESS.md, then stop.
~~~

## [06 Guest cart and checkout](phases/06-checkout.md)

~~~text
Read AGENTS.md, PROGRESS.md and phases/06-checkout.md. Use phase-guide, storefront-ui, tenant-data, bakery-orders, verify-demo. Check the previous milestone first. Implement only Phase 06 in app/ and update related documentation. Stay local. Run the applicable checks (T09,T10,T11), report actual results and explain in simple Roman Urdu how I can verify: One two-pound cake plus Central costs Rs 3,050. Repeat submit creates one record. Invalid date or area creates none. Update PROGRESS.md, then stop.
~~~

## [07 Owner queue and private tracking](phases/07-tracking.md)

~~~text
Read AGENTS.md, PROGRESS.md and phases/07-tracking.md. Use phase-guide, storefront-ui, tenant-data, bakery-orders, verify-demo. Check the previous milestone first. Implement only Phase 07 in app/ and update related documentation. Stay local. Run the applicable checks (T12,T13), report actual results and explain in simple Roman Urdu how I can verify: Owner moves confirmed to preparing. A tracking refresh displays the event. A link for a different purpose fails. Update PROGRESS.md, then stop.
~~~

## [08 Custom request and quote conversion](phases/08-quotes.md)

~~~text
Read AGENTS.md, PROGRESS.md and phases/08-quotes.md. Use phase-guide, storefront-ui, tenant-data, bakery-orders, media-cloud, verify-demo. Check the previous milestone first. Implement only Phase 08 in app/ and update related documentation. Stay local. Run the applicable checks (T14,T15), report actual results and explain in simple Roman Urdu how I can verify: Rs 5,100 stays Rs 5,100 after conversion. The second acceptance cannot create another order. Update PROGRESS.md, then stop.
~~~

## [09 Manual receipts and deposits](phases/09-payments.md)

~~~text
Read AGENTS.md, PROGRESS.md and phases/09-payments.md. Use phase-guide, storefront-ui, tenant-data, bakery-orders, media-cloud, verify-demo. Check the previous milestone first. Implement only Phase 09 in app/ and update related documentation. Stay local. Run the applicable checks (T16,T17), report actual results and explain in simple Roman Urdu how I can verify: A photo alone leaves Rs 5,100 due. Verification of Rs 2,550 leaves Rs 2,550. Cash balance allows completion. Update PROGRESS.md, then stop.
~~~

## [10 Reports and simulated subscriptions](phases/10-reports.md)

~~~text
Read AGENTS.md, PROGRESS.md and phases/10-reports.md. Use phase-guide, storefront-ui, tenant-data, bakery-orders, verify-demo. Check the previous milestone first. Implement only Phase 10 in app/ and update related documentation. Stay local. Run the applicable checks (T18,T19), report actual results and explain in simple Roman Urdu how I can verify: Cocoa House shows Rs 8,150 delivered sales after completing both fixtures. Sara shows zero. No double counting. Update PROGRESS.md, then stop.
~~~

## [11 Integration tests and accessibility](phases/11-quality.md)

~~~text
Read AGENTS.md, PROGRESS.md and phases/11-quality.md. Use phase-guide, storefront-ui, tenant-data, bakery-orders, media-cloud, verify-demo. Check the previous milestone first. Implement only Phase 11 in app/ and update related documentation. Stay local. Run the applicable checks (T01–T20), report actual results and explain in simple Roman Urdu how I can verify: Every local core test has evidence or a named blocker. No unresolved money or isolation failures before deployment. Update PROGRESS.md, then stop.
~~~

## [12 Cloudflare and viva](phases/12-release.md)

~~~text
Read AGENTS.md, PROGRESS.md and phases/12-release.md. Use phase-guide, tenant-data, media-cloud, verify-demo. Check the previous milestone first. Implement only Phase 12 in app/ and update related documentation. Perform local preflight only. Mark remote deployment pending until I explicitly request it. Run the applicable checks (T21), report actual results and explain in simple Roman Urdu how I can verify: Show two independent stores and both order paths. State whether deployment is verified or pending. Update PROGRESS.md, then stop.
~~~

## Resume after a new chat

~~~text
Read AGENTS.md and the latest PROGRESS.md handoff. Inspect the current Git changes. Identify the first incomplete phase and explain what already works. Resume only its unfinished steps. Do not regenerate the project or overwrite working files. Run relevant tests and update evidence.
~~~

## Repair a failed step

~~~text
Reproduce the earliest failing check in the current phase locally. Read the error and inspect package versions, bindings and migrations. Explain the cause in Roman Urdu. Make the smallest compatible fix, add a regression test and rerun the failed check and build. Do not delete local data, weaken tests, change the stack or start another phase.
~~~

## UI review

~~~text
Use storefront-ui and verify-demo. Inspect the implemented views at 360 and 1280 px. Fix overflow, keyboard access, touch target sizes, empty states and contrast while preserving API behavior. Report what you actually saw. List any manual checks still needed.
~~~

## Publish only when you intend to make the demo public

~~~text
Use docs/DEPLOY.md for Phase 12. I authorize publication of this fictional BakeFlow demo to my selected Cloudflare demo project only. Confirm the active account and target, avoid paid upgrades and do not overwrite existing unrelated resources. Stop for manual sign-in or secret entry if needed. Run T21 and give the observed URL, deployment version and rollback notes. Never paste credentials into chat.
~~~

## Teach me

~~~text
Pick the most important function changed today. Explain input, output, data flow and one failure case in Roman Urdu. Ask me three viva questions and wait for my answers before giving corrections. Compare my explanation to the actual code.
~~~
