# REST contract

Prefix /api. JSON except multipart uploads. Success returns {data: ...}. Errors return {error:{code,message,fields?}}. Use 201 created, 200 read/update, 400 malformed, 401 missing session, 403 permission/plan, 404 unavailable scoped resource, 409 duplicate or stale state, 413 too large, 422 invalid fields. Validate all mutations and same-origin cookie requests. No PII in error logs.

| Actor | Method and path | Behavior |
|---|---|---|
| Public | GET /health | Return ok and environment without secrets |
| Owner/admin | /auth/* | Mount Better Auth handler. Use matching React client for signup, login, logout and session. |
| Signed in | GET /me, POST /bakery | Role and own shop summary. Create one pending store per owner. |
| Admin | GET /admin/summary, GET /admin/bakeries, PATCH /admin/bakeries/:id | Aggregate counts, approve, suspend, reinstate or change plan. No admin signup. |
| Owner | GET/PATCH /owner/store | Profile and publication. Validate slug once then freeze it. |
| Owner | GET/POST /owner/categories, /owner/areas, /owner/products | Lists or creation. PATCH corresponding /:id. Product includes variants. Archive via active false. |
| Owner | POST /owner/media, GET /owner/media/:id | Upload purpose-bound image or stream permitted file. |
| Public | GET /stores/:slug | Published settings, enabled extras, categories, areas, gallery and safe image links. |
| Public | GET /stores/:slug/products, GET /stores/:slug/products/:id | Active variants only. Filter by category. |
| Public | GET /stores/:slug/images/:id | Published public-purpose files only. |
| Guest | POST /stores/:slug/orders | Retry header Idempotency-Key. Return reference, total and tracking credential. |
| Guest | POST /stores/:slug/requests | Multipart brief and optional image. Return private request credential. |
| Private guest | GET /request, POST /request/decision | Request bearer credential. Decision accepts or declines one current quote. Accept includes payment method. |
| Private guest | GET /track, POST /track/proofs | Order bearer credential. Return summary and events or accept proof and amount with retry key. |
| Owner | GET /owner/requests, POST /owner/requests/:id/quote, PATCH /owner/requests/:id | List, quote once, or reject an open request. |
| Owner | GET /owner/orders, GET /owner/orders/:id, PATCH /owner/orders/:id/status | Filter by day or state. Validate transition and append event. |
| Owner | POST /owner/orders/:id/cash, PATCH /owner/payments/:id | Record collected amount or review pending receipt once. |
| Owner | GET /owner/reports | Counts, delivered value, verified collections and optional daily totals. |

## Checkout example

~~~json
{"guestName":"Demo Guest","phone":"03000000000","items":[{"variantId":"cocoa-2lb","quantity":1}],"mode":"delivery","areaId":"central","address":"Demo Street 1","serviceDate":"2030-01-15","slot":"16-19","method":"cod"}
~~~

Replace example IDs and date with seeded identifiers and tomorrow. Send a fresh retry key. With the documented fixtures expect PKR 3,050 and status pending. Ignore browser price values, merge duplicate lines and validate aggregate quantity. On a changed displayed price ask for reconfirmation using 409 and a fresh cart summary.

## Allowed transitions

- Store pending → approved → suspended → approved. Rejected applications can be revised and resubmitted to pending. Publish flag requires approval.
- Request open → rejected or quoted → declined, expired or accepted. One quote per request. Expiry is an owner-selected future instant before fulfillment. New request for a revision.
- Order pending → confirmed → preparing → ready → out_for_delivery → delivered. Pickup skips out_for_delivery. Pending may be rejected and confirmed may be cancelled only with zero verified funds. Terminal states cannot be edited.
- Payment proof pending → verified or rejected. Cash recorded by owner enters verified immediately. Payment status unpaid, partial or paid. Require advance before confirmation and full payment before delivered. Allow remaining cash to be recorded at handoff. A positive advance requires a transfer method at acceptance.
- Click-to-chat uses merchant number and public order reference only. The confirmation page gives the customer a copy-link action. Keep private tracking links out of automatic messages.
