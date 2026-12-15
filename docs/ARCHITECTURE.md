# Architecture • one Worker, many stores

The React app displays the current shop. Hono runs the decisions. D1 is authoritative for records and prices. R2 stores image bytes. The same Worker serves built frontend files and /api/* on one origin. No separate frontend host, custom domain or paid gateway is part of the MVP.

~~~mermaid
flowchart TD
  G[Guest] --> UI[React routes]
  O[Owner] --> UI
  A[Platform admin] --> UI
  UI -->|same origin JSON or multipart| H[Hono on Cloudflare Workers]
  H --> P[Published store resolver]
  H --> S[Better Auth session and role checks]
  H --> T[Private link verifier]
  P --> B[Catalog and order services]
  S --> B
  T --> B
  S --> D[(D1)]
  B -->|prepared SQL and batches| D
  B -->|object keys| R[(Private R2 bucket)]
  UI -. manual contact .-> W[WhatsApp link]
~~~

## Folder boundaries

~~~text
app/
  src/                 React app, pages, components, styles, API client
  worker/index.ts      Hono routes and JSON errors
  worker/auth/         auth instance, session lookup, owner and admin guards
  worker/services/     catalog, checkout, quotes, payments, reports
  worker/db/           prepared statements taking an explicit bakeryId
  shared/              validation schemas, money and date helpers
  migrations/          versioned D1 SQL including generated auth schema
  tests/               unit and local integration suites
  wrangler.jsonc       DB and MEDIA bindings, SPA fallback, API routing
  .dev.vars            local secrets only, ignored
~~~

## Request boundaries

1. Public catalog resolves a normalized slug to one active, published bakery. Return a narrow public projection. Every product query includes its bakery ID.
2. Owner routes resolve the signed-in user through Better Auth on the server and load their shop. Admin routes require a separately assigned administrator record. Client-side route guards improve navigation only.
3. Guest request and order links use separate random 32-byte secrets. Store hashes in D1. Put the secret in the URL fragment, read into memory and send as a bearer header to the matching API. No analytics on these pages. Hide contact details, private files and secrets from reports, logs and error responses.
4. Never share personalized responses in public caches. R2 stays private. Public image handler checks published ownership and image purpose. Private handler checks owner or scoped guest authorization before streaming. Demo retention ends when the project data is removed by the owner.

## Standard checkout sequence

~~~mermaid
sequenceDiagram
 participant C as Customer
 participant W as Worker
 participant D as D1
 C->>W: Submit variants, quantities, address, date and retry key
 W->>D: Resolve bakery, variant prices and delivery fee
 D-->>W: Active menu and fees
 W->>W: Validate requested day and compute total
 W->>D: Atomic batch writes order, snapshots and first event
 D-->>W: Committed or failed
 W-->>C: Reference, tracking link and total
~~~

## Custom order

~~~mermaid
flowchart LR
 A[Guest brief] --> B[Owner review]
 B --> C[Reject]
 B --> D[Quote total and advance]
 D --> E[Declined]
 D --> F[Accepted once]
 F --> G[Order pending]
 G --> H[Verify required deposit]
 H --> I[Confirmed]
 I --> J[Preparing]
 J --> K[Ready]
 K --> L[Collected or delivered]
~~~

## Failure handling

A D1 batch is atomic for its SQL statements. A conditional update affecting zero rows is still a successful SQL statement. Guard dependent inserts with matching predicates and unique constraints. Verify changes. R2 and D1 do not share a transaction. If a file write succeeds and metadata fails, remove only the new unreferenced object or record it for cleanup. Return a retryable error without losing the form.

## Trade-offs

Plain CSS and prepared SQL reduce setup and make the viva easier to explain. The team must write and test tenant filters explicitly. Store paths avoid DNS work. A click-to-chat link opens a draft and never sends automatically. The UI does not need an always-on queue. Add branches, billing and custom hosts only after validating this prototype.
