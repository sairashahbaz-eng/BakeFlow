# BakeFlow Architecture & Workflow Diagrams

## 1. System Architecture
```mermaid
flowchart LR
  Browser["React SPA (Vite + React Router)"] -->|"/api/* (same-origin)"| Worker["Cloudflare Worker (Hono)"]
  Worker -->|"Auth & Sessions"| BetterAuth["Better Auth (Kysely + D1)"]
  Worker -->|"SQLite Queries & Batches"| D1["Cloudflare D1 (bakeflow-demo)"]
  Worker -->|"Private Media & Proofs"| R2["Cloudflare R2 (bakeflow-demo-media)"]
```

## 2. Order, Payment & Tracking Workflow
```mermaid
flowchart TD
  Cart["Guest Cart (per-shop localStorage)"] -->|"POST /api/stores/:slug/orders (Idempotency-Key)"| Checkout["Server Price & Area Validation + Atomic D1 Batch"]
  Checkout -->|"Returns private #token"| Track["Private Tracking (/track#token, no-store)"]
  Track -->|"Upload Proof (R2)"| Proof["Pending Payment Proof"]
  Proof -->|"Owner Verify / Cash"| Paid["Verified Paid >= Total"]
  Paid -->|"Owner Status Transitions"| Delivered["Delivered (Counted in Reports)"]
```
