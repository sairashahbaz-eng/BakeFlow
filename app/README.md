# BakeFlow App

Local-first Cloudflare Worker + React + Hono + D1 application for the BakeFlow prototype.

## Prerequisites & Local Setup

1. Copy `.dev.vars.example` to `.dev.vars` and fill independent local 32+ byte random values for `BETTER_AUTH_SECRET` and `TRACKING_SECRET`. Keep `BETTER_AUTH_URL=http://localhost:5173`. Never commit `.dev.vars`.
2. Install dependencies and apply local D1 migrations from `app/`:

```powershell
npm.cmd ci
npx.cmd wrangler d1 migrations apply bakeflow-demo --local
npx.cmd wrangler d1 execute bakeflow-demo --local --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
npm.cmd run dev
```

## Auth Adapter & Migrations

- **Pinned auth stack:** `better-auth@1.7.30`, `kysely@0.29.9`, `kysely-d1@0.4.0`.
- **Auth migration (`migrations/0001_auth.sql`):** Generated offline from the pinned Better Auth Kysely SQLite schema (`user`, `session`, `account`, `verification`). Do not hand-edit generated auth tables.
- **Admin authorization (`migrations/0002_admins.sql`):** Separate `admins(id, user_id, created_at)` table referencing `"user"("id")`. Public registration always creates an `owner` user with no role selector.

## Local Admin Provisioning

Admin assignment stays completely outside public registration. After registering a fictional demo administrator account through `/register` (for example, `admin@bakeflow.local`):

1. Look up the user ID in local D1:

```powershell
npx.cmd wrangler d1 execute bakeflow-demo --local --command "SELECT id, email, name FROM user WHERE email = 'admin@bakeflow.local'"
```

2. Insert that exact `user_id` into `admins` with a server/CLI-generated text ID (replace `<USER_ID>` and `<ADMIN_ROW_ID>`):

```powershell
npx.cmd wrangler d1 execute bakeflow-demo --local --command "INSERT INTO admins (id, user_id) VALUES ('<ADMIN_ROW_ID>', '<USER_ID>')"
```

3. Verify the row exists and then sign in through `/login` to access `/admin`:

```powershell
npx.cmd wrangler d1 execute bakeflow-demo --local --command "SELECT id, user_id, created_at FROM admins"
```

## Verification Scripts

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run lint
npm.cmd run build
```
