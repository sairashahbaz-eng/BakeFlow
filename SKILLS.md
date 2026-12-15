# Skills for the agent and the student

Open the folder containing AGENTS.md in Antigravity. Each skill has its own SKILL.md with a name and description. The prompts name relevant skills. If discovery fails, tell the agent to open the file directly. These are instructions for the AI, not packages to install.

- [phase-guide](.agents/skills/phase-guide/SKILL.md) — Plan a BakeFlow phase, resume interrupted work or hand off a milestone.
- [storefront-ui](.agents/skills/storefront-ui/SKILL.md) — Build and review BakeFlow React storefront, dashboard, forms and responsive layouts.
- [tenant-data](.agents/skills/tenant-data/SKILL.md) — Create D1 migrations, Better Auth sessions, store resolution and scoped repositories.
- [bakery-orders](.agents/skills/bakery-orders/SKILL.md) — Implement checkout, quotes, status transitions, advance calculations and sales reconciliation.
- [media-cloud](.agents/skills/media-cloud/SKILL.md) — Configure Cloudflare Vite Worker bindings, image handling and deployment checks.
- [verify-demo](.agents/skills/verify-demo/SKILL.md) — Run acceptance checks, diagnose regressions and prepare evidence for BakeFlow viva.

## What you should understand before the viva

| Weeks | Learn | Prove it yourself |
|---|---|---|
| 1–2 | Files, terminal, Git, React components, props, HTTP | Change a heading and explain /api/health. |
| 3–4 | SQL keys, sessions, roles, tenant scope | Explain how an owner is linked to one store. |
| 5–6 | Forms, React state, image storage, CSS | Add a variant and change a theme. |
| 7–8 | JSON requests, server validation, SQL batches | Calculate one cart and trace its event. |
| 9–10 | State transitions, duplicate handling, payments | Explain why an uploaded receipt is still unpaid. |
| 11–12 | Grouping, aggregation and testing | Manually reconcile the two sample orders. |
| 13–14 | Cloudflare bindings, migrations and delivery | Explain what would break if MEDIA were missing. |

After each phase ask the agent to teach one function line by line and quiz you on it. Save your own explanation in the evidence log.
