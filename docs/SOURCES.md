# Official implementation references

Check versions at implementation time. Record package versions in PROGRESS.md. These are primary references for the chosen design. No external bakery source code or actual private workflow was inspected.

- [Antigravity project rules](https://antigravity.google/docs/rules/) and [skills](https://antigravity.google/docs/skills/) for workspace discovery.
- [Cloudflare React + Vite](https://developers.cloudflare.com/workers/framework-guides/web-apps/react/) for scaffolding and API setup.
- [Worker static assets](https://developers.cloudflare.com/workers/static-assets/) for SPA deployment.
- [D1 local development](https://developers.cloudflare.com/d1/best-practices/local-development/) and [SQL statements](https://developers.cloudflare.com/d1/sql-api/sql-statements/) for local databases and batch behavior.
- [R2 Worker API](https://developers.cloudflare.com/r2/get-started/workers-api/) for object bindings.
- [Better Auth relational database adapters](https://better-auth.com/docs/adapters/other-relational-databases) and [Better Auth installation](https://www.better-auth.com/docs/installation) for D1 compatibility and schema generation. Check the chosen version's exact dialect requirements.
- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [R2 pricing](https://developers.cloudflare.com/r2/pricing/) before enabling remote services. No cost guarantee.
