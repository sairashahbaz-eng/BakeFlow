# BakeFlow User Guide (Owners & Admins)

## 1. Bakery Owners
1. **Register & Onboard:** Sign up at `/login`, then create your bakery profile (name, unique slug, city, phone). Your store starts as `pending` and stays hidden from `/stores` until an Admin approves it.
2. **Publish Storefront:** Once approved, open `/dashboard` to set `About`, `FAQ`, `Accent` color, upload your logo/banner, and toggle **Publish** so customers can browse `/stores/<slug>`.
3. **Manage Catalog & Areas (`/dashboard/catalog`):**
   - Create categories, products, and weight variants (positive PKR prices).
   - Add active delivery areas and fees (e.g., Central PKR 250 / Karachi PKR 400).
   - **Plan limits:** Free allows up to **5 active products**; Pro/Premium unlock higher limits, custom cake requests, and gallery photos.
4. **Orders & Fulfillment (`/dashboard/orders`):**
   - Filter orders by date and status.
   - Move orders through `pending` → `confirmed` → `preparing` → `ready` → `delivered`.
   - Orders with an advance deposit cannot be confirmed until the advance is verified, and no order can be marked `delivered` until `verifiedPaid >= total`.
5. **Payments & Cash (`/dashboard/payments`):**
   - Review customer-uploaded payment proofs (`verify` or `reject`).
   - Record cash payments (`POST /api/owner/orders/:id/cash`) up to the remaining balance.
6. **Custom Requests (`/dashboard/requests`):** (Pro/Premium) Review customer briefs, send an inclusive PKR quote with optional advance deposit and expiry, and convert accepted quotes into orders.
7. **Reports (`/dashboard/reports`):** View delivered sales (`delivered_at` in `Asia/Karachi`), verified collections, active order count, and (Premium only) the 7-day breakdown chart.

## 2. Platform Admins
1. **Approval Queue (`/admin`):** Review `pending` bakeries and `approve` or `reject` (with reason).
2. **Plans & Moderation:**
   - Change simulated plans (`free`, `pro`, `premium`). Downgrading preserves existing data/reports while blocking new restricted actions.
   - **Suspend / Reinstate:** Suspending hides `/stores/<slug>` from public browsing while keeping existing private `/track#<token>` links accessible.
