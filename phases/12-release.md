# 12 • Cloudflare and viva

Weeks 13–14. Start after Integration tests and accessibility. Read docs/SCOPE.md and docs/ARCHITECTURE.md. Use docs/API.md, DATABASE.md and UI.md in docs/ as contracts.

## Skills

phase-guide, tenant-data, media-cloud, verify-demo

## Implementation order

1. Run the local release checklist and Wrangler dry run in docs/DEPLOY.md. Prepare a local backup demo. Separate preflight from remote actions.

2. Only on an explicit publish request use the remote checklist. Provision demo resources, configure production secrets and origin, apply reviewed migrations and deploy. Check real URL and private access.

3. Run T21 on the remote demo. If blocked document the local result separately. Record deployment version and fallback steps.

4. Prepare a short user guide, test evidence, updated diagrams, AI use log and viva script. Replace proposal identity fields manually.

## Check

Show two independent stores and both order paths. State whether deployment is verified or pending.

Use [test cases](../docs/TESTS.md) T21. Record observed behavior, screenshots or terminal output, and any missing dependency. If blocked, retain completed changes and use the repair prompt. Never mark an unrun test passed.

## Paste into Antigravity

~~~text
Read AGENTS.md, PROGRESS.md and phases/12-release.md. Use phase-guide, tenant-data, media-cloud, verify-demo. Check the previous milestone first. Implement only Phase 12 in app/ and update related documentation. Perform local preflight only. Mark remote deployment pending until I explicitly request it. Run the applicable checks (T21), report actual results and explain in simple Roman Urdu how I can verify: Show two independent stores and both order paths. State whether deployment is verified or pending. Update PROGRESS.md, then stop.
~~~
