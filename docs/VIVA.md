# Final submission and six-minute viva

## Before class

Fill student, roll number, department, course, supervisor and semester in the Word proposal. Match university formatting and disclose AI use under your department rules. Keep version history, source and lockfile, schema migrations, diagrams, screenshots, acceptance log and README. Remove secrets and personal information. Open two browser profiles and a guest window. Keep local demo running in case connectivity fails.

## Live walkthrough

| Time | Show | Explain |
|---|---|---|
| 0:00–0:45 | Sara and Cocoa store pages | One application resolves the slug and applies each theme. |
| 0:45–1:25 | Free store with five products | Show the plan limit and explain server enforcement. |
| 1:25–2:20 | Cocoa checkout and owner queue | 2800 + 250 = 3050. Follow the private link after confirmation. |
| 2:20–3:40 | Prepared design brief, quote and acceptance | Inclusive price 5100. Show how duplicate acceptance is prevented. |
| 3:40–4:30 | Pending receipt and verified deposit | 2550 remains due until cash is collected. |
| 4:30–5:15 | Complete both orders and open reports | 8150 delivered sales. Verify Sara shows zero. |
| 5:15–6:00 | Architecture and test results | Explain D1 vs R2, tenant isolation and one known limitation. |

## Quick user guide

Owner registers, sets a unique slug, waits for approval, adds categories and variants, sets areas and publishes. Guest chooses a product or submits a custom brief, saves the private link, and checks progress. Owner responds to requests, reviews proof and updates fulfillment. Admin manages store availability and simulated plan assignment.

## Viva questions

1. Why SaaS? Multiple independent bakeries share one deployed application, with limits assigned per shop.
2. Does a slug authorize changes? No. The server obtains owner identity from a session and resolves the authorized bakery.
3. Why separate R2 and D1? Photos are objects. Order relationships, amounts and status history need SQL queries.
4. What protects a past price? Order items store the purchased label and amount.
5. Why distinguish payment and order state? A cake can be preparing with only the deposit paid.
6. How is retry handled? The same checkout attempt reuses a key. A unique conversion also prevents duplicate quote orders.
7. What is simulated? Plan payments and transfer instructions. There is no gateway, rider tracking or automatic WhatsApp delivery.
8. What did you personally learn? Explain a function you reviewed, an error you fixed and the test that proved it. Use your own evidence.

## AI assistance record

| Date | Task | Tool and suggestion | My verification | Change I made |
|---|---|---|---|---|
| | | | | |

Report actual implementation differences from the proposal. Never submit planned checks as completed results.
