---
name: verify-demo
description: "Run acceptance checks, diagnose regressions and prepare evidence for BakeFlow viva."
---

# verify-demo

Read docs/TESTS.md. Compare expected behavior to actual code and seeded fixtures. Run typecheck, unit tests, local integration tests and build where available. Log commands with actual exit status. For each applicable scenario mark pass, fail, blocked or unrun. Capture redacted screenshots if browser tools are available. Repair the smallest reproducible defect and rerun dependent cases. Do not replace a failing test with a weaker assertion. Give the student manual checks for anything unobserved.

