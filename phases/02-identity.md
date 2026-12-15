# 02 • Local D1 and owner authentication

Weeks 3. Start after Local React and Worker setup. Read docs/SCOPE.md and docs/ARCHITECTURE.md. Use docs/API.md, DATABASE.md and UI.md in docs/ as contracts.

## Skills

phase-guide, tenant-data, media-cloud, verify-demo

## Implementation order

1. Add a local DB binding and ignored .dev.vars with local auth origin and secret. Prepare a safe .dev.vars.example. Follow docs/DEPLOY.md.

2. Check Better Auth D1 support for the installed release. Choose one compatible adapter, record it and generate its SQLite migration using the matching CLI. Add admins(user_id). Test migration before continuing.

3. Mount /api/auth/* and implement React login, signup, logout and GET /api/me. Default registration is owner. Use a separate local provisioning step for one existing admin user ID.

4. Protect dashboard and admin server routes. Build form errors, sign-out and session persistence. Write the local admin provisioning instructions in app/README.md.

5. Create two fictional owners and an unrelated demo administrator. Use local fixtures only.

## Check

Refresh preserves login. Logout removes access. A normal owner cannot open the admin data. No public role selector.

Use [test cases](../docs/TESTS.md) T02. Record observed behavior, screenshots or terminal output, and any missing dependency. If blocked, retain completed changes and use the repair prompt. Never mark an unrun test passed.

## Paste into Antigravity

~~~text
Read AGENTS.md, PROGRESS.md and phases/02-identity.md. Use phase-guide, tenant-data, media-cloud, verify-demo. Check the previous milestone first. Implement only Phase 02 in app/ and update related documentation. Stay local. Run the applicable checks (T02), report actual results and explain in simple Roman Urdu how I can verify: Refresh preserves login. Logout removes access. A normal owner cannot open the admin data. No public role selector. Update PROGRESS.md, then stop.
~~~
