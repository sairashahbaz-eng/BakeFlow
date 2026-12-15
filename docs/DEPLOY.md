# Cloudflare runbook

Use the generated project's installed Wrangler through npx from app/. Examples assume root-level Wrangler config inside app/, D1 name bakeflow-demo, binding DB, R2 binding MEDIA and bucket bakeflow-demo-media. Pick an available unique name if needed and update the config consistently. Check the installed CLI help before any remote operation.

## 1. Scaffold once during Phase 01

~~~powershell
npm.cmd create cloudflare@latest -- app --framework=react
Set-Location app
npm.cmd install hono react-router-dom zod
npm.cmd install -D vitest
npm.cmd run dev
~~~

Choose TypeScript and no deployment. Skip scaffold if already created. Keep the generated Worker entry and Vite plugin. Set assets.not_found_handling to single-page-application and route /api/* to Worker first. Use the printed URL. Do not scaffold over existing files.

## 2. Local bindings during Phases 02–04

Merge the following keys with the generated wrangler.jsonc. Keep the generated name, main, assets and compatibility date. Enable nodejs_compat where required by the auth adapter. Check your installed Wrangler supports local-only IDs. Never treat the placeholder as a deployed ID.

~~~json
{
  "d1_databases": [{"binding":"DB","database_name":"bakeflow-demo","database_id":"00000000-0000-0000-0000-000000000000","migrations_dir":"migrations"}],
  "r2_buckets": [{"binding":"MEDIA","bucket_name":"bakeflow-demo-media"}]
}
~~~

Ignore .dev.vars, .env files, .wrangler/, dist/ and node_modules/ in Git. Use .dev.vars for BETTER_AUTH_URL matching the exact local origin, BETTER_AUTH_SECRET and a separate TRACKING_SECRET. Generate independent strong random values locally, never in chat or browser VITE_ variables. Keep secrets stable. Treat all local state as fictional. For auth generate SQLite SQL for the pinned adapter using the matching Better Auth CLI and a generation config that can run outside the Worker. Do not call a live database from a schema generation script.

~~~powershell
npx.cmd wrangler types
npx.cmd wrangler d1 migrations create bakeflow-demo auth
~~~

Populate that migration with the reviewed generated SQL before applying. Use subsequent names for new migrations. Do not regenerate existing migration files.

~~~powershell
npx.cmd wrangler d1 migrations apply bakeflow-demo --local
npx.cmd wrangler d1 execute bakeflow-demo --local --command "SELECT name FROM sqlite_master WHERE type='table'"
npm.cmd run dev
~~~

Use the same local persistence settings for CLI and Vite. Register fictional accounts through the app, then add the intended admin user ID to admins through a reviewed local provisioning command documented in Phase 02. Do not auto-promote the first registrant. Local R2 emulation does not upload files to the real bucket.

## 3. Preflight during Phase 12

~~~powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:integration
npm.cmd run build
npx.cmd wrangler deploy --dry-run
~~~

The scripts must exist in app/package.json. Verify the dry run targets the generated Worker build and static assets. Fix failures before release. Check account requirements, usage and R2 billing activation. Keep a local demonstration available.

## 4. Remote demo only

Perform only with explicit intent to publish. Sign in personally. Select a dedicated demonstration account or project. Confirm names are unused or belong to this project. Check existing database backups before migration. Do not run creation commands twice.

~~~powershell
npx.cmd wrangler login
npx.cmd wrangler whoami
npx.cmd wrangler d1 create bakeflow-demo
npx.cmd wrangler r2 bucket create bakeflow-demo-media
~~~

Copy returned D1 ID into config. Keep one entry per binding if CLI added entries. Determine the final Workers URL from the chosen Worker name and account subdomain. Set BETTER_AUTH_URL to that exact HTTPS origin in deployed nonsecret vars. Use same-origin auth and no wildcard trusted origins. Keep R2 private. Configure secrets through Cloudflare's secret prompts. If first deployment requires an existing Worker, create a dedicated placeholder with no app data or accessible business routes first. Ensure app fails closed with missing secrets.

~~~powershell
npx.cmd wrangler secret put BETTER_AUTH_SECRET
npx.cmd wrangler secret put TRACKING_SECRET
npx.cmd wrangler d1 migrations list bakeflow-demo --remote
npx.cmd wrangler d1 migrations apply bakeflow-demo --remote
npm.cmd run build
npm.cmd run deploy
~~~

Confirm the returned URL matches auth settings. Provision only the designated demo admin using the reviewed remote equivalent of Phase 02. Add fictional shops through the UI. Local data does not travel with a deployment. Run T21, record URL, release version, timestamp and known issues. Do not publish receipts, passwords or tracking links in reports.

## 5. Common problems and recovery

| Symptom | Check first |
|---|---|
| npm not recognized | Reopen terminal after Node installation. On Windows use npm.cmd. |
| Cannot find package.json | Open app/ after Phase 01. |
| Missing DB or MEDIA | Compare binding names and regenerate types. Restart Vite. |
| No such table | Compare local vs remote target, migration list and persistence directory. |
| Auth origin error | Compare protocol, host and port with BETTER_AUTH_URL. |
| API gives HTML | Check SPA fallback and Worker route order. |
| Upload blocked | Check size, signature, account activation and binding. Keep private objects private. |

If a release breaks, stop accepting demo writes. Restore the last known compatible Worker version from deployment history. Worker rollback does not undo database migrations or media changes. Prefer compatible forward SQL fixes. If no safe release exists, take the demo offline and use the local build.
