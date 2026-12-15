---
name: tenant-data
description: "Create D1 migrations, Better Auth sessions, store resolution and scoped repositories."
---

# tenant-data

Read docs/DATABASE.md and docs/API.md. Inspect actual generated auth names and DB bindings. Document which identity authorizes each handler. Add forward-only SQL, composite keys and named indexes. Bind parameters. Apply to local D1 only during development. Query the schema and test with two independent fictional owners. Verify public queries return only published fields and owner mutations only affect their bakery. Exercise empty results, duplicate keys and an upgraded local schema. Report changed tables and regression tests.

