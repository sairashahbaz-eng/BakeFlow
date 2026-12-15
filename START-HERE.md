# BakeFlow • Antigravity se website banane ka tareeqa

Ye development kit hai. Website ka code Phase 01 mein generate hoga. Abhi npm run dev chalane se site start nahi hogi. Proposal English mein hai, prompts bhi English mein hain. Agent se explanation Roman Urdu mein lo.

## Pehli dafa setup

1. ZIP extract karo. Short path rakho, misaal D:\Projects\BakeFlow. ZIP ke andar se edit mat karo. Antigravity mein **Open Folder** se woh folder kholo jahan AGENTS.md, PROGRESS.md, docs, phases aur .agents ek saath hain. Agar folder hidden ho to Explorer mein hidden items show karo.
2. [Node.js LTS](https://nodejs.org/), [Git](https://git-scm.com/downloads) aur [Google Antigravity](https://antigravity.google/) install karo. Terminal dobara kholo. PowerShell mein neeche wali commands ek ek karke chalao. npm policy error aaye to npm.cmd use karo. Version numbers aur True milna chahiye.

~~~powershell
node --version
npm.cmd --version
git --version
Test-Path .\AGENTS.md
Get-ChildItem .\.agents\skills
~~~

3. Antigravity mein sign in karo. Agent chat mein neeche wala first prompt paste karo. Agar skills auto-load na hon, agent ko relevant SKILL.md ka exact path do. Extra extension, MCP server ya paid domain ki zaroorat nahi.
4. Cloudflare account remote demo ke liye chahiye. Pehle local app banao. Password, tokens, payment proof aur private student data agent chat mein paste mat karo. Real deployment se pehle docs/DEPLOY.md dekho.

## First prompt

~~~text
Open AGENTS.md, PROGRESS.md, docs/ARCHITECTURE.md, docs/SCOPE.md and phases/01-foundation.md. List the six local skill names and read the ones required by Phase 01. Explain the plan in simple Roman Urdu, then implement ONLY Phase 01 in app/. Preserve every kit file. Use the terminal to check prerequisites and run the actual tests and build. Keep everything local. Tell me the exact local URL, files changed, evidence, blockers and what to click. Update PROGRESS.md honestly and stop after this phase.
~~~

## Har phase ka routine

1. PROMPTS.md mein current phase ka prompt paste karo. Ek waqt mein ek hi phase. Agent ki terminal changes review karo. Agar agent sirf plan de to likho “Implement the current phase now and run its checks locally.”
2. Phase file ka **Check** khud bhi karo. Browser mein wohi local URL kholo jo terminal print kare. Screenshots mein dummy data rakho. Result PROGRESS.md aur docs/TESTS.md mein likhwao.
3. Check fail ho to PROMPTS.md ka repair prompt do. Agla phase tab shuru karo jab dependency ready ho. Chat reset ho jaye to resume prompt do.
4. Har successful phase ke baad repository root se git status --short dekho. Git initialize nahin hua to git init karo. Sirf reviewed source, docs, migrations aur package-lock.json stage karo. .dev.vars, .env, .wrangler, node_modules, dist, receipts aur personal files exclude karo. git diff --cached --stat check karo. Phir git commit -m "Complete phase 01" chalao, number change karte jao. Push zaroori nahi.
5. Agle din root se cd app phir npm.cmd run dev. Fresh checkout mein lockfile ho to pehle npm.cmd ci. Server band karne ke liye Ctrl+C. DB reset karne ki zaroorat nahi.

## Kaunsi file kis kaam ke liye hai?

- [Proposal](PROPOSAL.md) ko university template ke mutabiq edit karo. DOCX copy bhi saath hai.
- [Scope](docs/SCOPE.md), [architecture](docs/ARCHITECTURE.md), [database](docs/DATABASE.md), [API](docs/API.md) aur [UI](docs/UI.md) agent ke reference hain.
- [Prompts](PROMPTS.md) aur [progress](PROGRESS.md) roz use honge. [Skills](SKILLS.md) mein AI aur student dono ki responsibilities hain.
- [Tests](docs/TESTS.md), [deployment](docs/DEPLOY.md) aur [viva](docs/VIVA.md) submission ke liye hain.
- [Official references](docs/SOURCES.md) par commands ya package changes verify karo.

**Midterm goal** Phase 05 tak do branded stores dikhao. **Final goal** Phase 12 tak dono order flows, report aur hosted demo dikhao. Agar semester chhota ho to pehle gallery polish, extra charts aur animations drop karo.
