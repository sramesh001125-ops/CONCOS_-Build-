# RaMYOS BuildCOSE: Construction Operating System with Agents and Labour Employment

**From Tender to Handover. From Site to Balance Sheet.** Version 4.2

Team: S Ramesh, Shanti Kiran

## Languages

Twelve: English, Hindi, Telugu, Tamil, Malayalam, Kannada, Marathi, Bengali, Gujarati, Punjabi, Odia, Urdu (right to left). The choice is saved on the device.

- Wording is in `src/locales/<code>.txt`, numbered like `en.txt`. To add a language: add its file and one line in `LANGS` (`src/i18n.ts`).
- `node scripts/review.mjs` writes `docs/translation-review.csv` for native-speaker reviewers. **All wording is AI-drafted and unreviewed.**
- Only the main wording is bundled. Other text stays in English unless `GEMINI_API_KEY` is set: then the server translates the fixed wording in `shared/strings.json` once per language and stores it (`server/translate.ts`). This uses your Gemini quota. It has been tested with a stand-in, not with a real key. Names and records typed by people are never sent.
- `node scripts/strings.mjs` refreshes `shared/strings.json` after wording changes.

## Walkthrough
Help > **Download walkthrough (PDF)** gives the ready copy (`public/walkthrough/`). Help > Walkthrough > **Make a fresh PDF** photographs the screens on your device and checks each one. The slideshow for video is optional.

## Employment and Workforce Exchange
Workers and mastris: Find work, My work profile, My bookings, Earnings. Employers: Find and recruit workforce, Find workers, Post work. Mastris also have a Mastri workspace.

- Requirement or search, then application or invitation, shortlist, written terms, both accept, booking, project register, attendance, wages, payment record, completion, history.
- Only workers who consented to be searchable appear. Phone numbers show to the other side only after a booking is confirmed.
- Practice data adds an invented mastri team, more workers and a second employer.

Documents: [API and records](docs/API.md), [exchange test report](docs/exchange-test-report.md).

## New in 4.0
Wage payment records (UPI and bank), labour addas and daily availability, mastri authority with limits, project position, procurement plan, Measurement Book, supplier, client and consultant access, site photos, maintenance registers, PIN recovery.

## What is partial or not built
See [the requirement-by-requirement matrix](docs/requirements-matrix.md), also inside the app at Capabilities and limitations. In short: no real SMS, phone verification, payouts, offline entry, country packs or AI reading of photos. Records are permanent only when `DATABASE_URL` points to PostgreSQL.

MCP (version 4.2): verified with the official MCP SDK client and Inspector (`node --import tsx scripts/mcp-verify.ts --inspector`, report in `docs/mcp-verification/`; guide in `docs/mcp-integration-guide.md`). Direct Amber integration has not yet been performed. Eight procurement specialists are callable on their own at `POST /mcp` (see [MCP](docs/mcp.md)); there is no ordering or approval tool.

Documents: [matrix](docs/requirements-matrix.md), [acceptance report](docs/acceptance-report.md), [walkthrough check](docs/walkthrough-check.md), [security](docs/security.md), [registers of modules and agents](docs/registers.md), [API](docs/API.md), [MCP](docs/mcp.md), [payments](docs/payments.md), [deployment, backup and recovery](docs/deployment.md), [competition disclosure](docs/competition.md).

## Run
    npm install
    npm run dev      # http://localhost:3000
    npm test         # acceptance tests
    npm run build && npm start

Node 20 or later. No external database or API key is needed to try it. For real records set `DATABASE_URL`.

## Try it in five minutes
1. Sign in > Construction company: create a company.
2. Agent command centre > **Load practice data** (invented records, empty company only).
3. Tap **Arrange cement and steel for the next slab**. Open each agent; approve or reject each action.
4. Labour assistant > type **Need 2 masons in Miyapur tomorrow at 900** > Run agents.
5. Tick "stop after 2 agents", run again, then **Resume**.
6. Bid documents > **alpha-switchgear**: a recommendation that cites file and line.

## How the agents work
    words (typed or spoken) -> managing agent plans -> specialist agents read records
    -> findings with sources, confidence, needs-a-person -> proposals
    -> a named person approves -> the ordinary API does the action -> auditor rechecks

- 25 agents (list and purpose on the Agent map screen; code in `server/agent/checks.ts`). Agent 10 is a Preview.
- Most are **deterministic rules over your records**, not language models. This is deliberate: same input, same answer, and every figure can be traced.
- Agents never write business records. Approval calls the normal API with the approver's own sign-in, so role and validation rules apply. Only a fixed list of actions is possible.
- Jobs are saved after every step; they can be paused, resumed after a restart, and checked again. A failing step is tried three times, then handed to a person.
- The same action is not proposed again while one is open, or within 7 days of a decision.
- Follow-up messages are kept inside the app. Nothing is sent outside.
- Every step and decision is logged.

## MCP server
`POST /mcp` (Streamable HTTP, stateless). Header `Authorization: Bearer <token>`; get a token from
`POST /api/auth/login` with `{"phone":"...","pin":"..."}`.

Tools: `list_agents`, `list_projects`, `start_job`, `run_agent`, `get_job`, `list_jobs`, `resume_job`, `level_bids`.
Results are structured JSON. There is **no approval tool**: only a person in the app can approve.

## AI model, cost and time
- Without a key: no model is called. Cost USD 0. A job over the practice data takes well under a second.
- With `GEMINI_API_KEY` (AI Studio Secrets or environment): model `gemini-3.5-flash` (`GEMINI_MODEL` to change) reads the goal, helps choose agents, reads labour requests in other languages, and reads facts the line parser misses in bid documents. A number or quote the source does not contain is rejected.
- Each job records model calls, tokens, cost (at USD 1.50 in / 9.00 out per million tokens) and time.
- **The model path has not yet been run with a real key.** No measured cost or time is claimed for it.

## Data
All practice, walkthrough and bid-package data is invented (`server/practice.ts`, `server/procure/samples/`). No real vendor or person is described.

## Google AI Studio
Build mode > Add files (+) > Import from GitHub > choose this repository.
If AI Studio proposes rewriting the server or the business rules, decline and keep `server/` and `shared/` as they are.

## Releases
Add an entry to `shared/changelog.ts` and set the same version in `package.json`. Then use Make a fresh PDF and save the file as `public/walkthrough/BuildCOSE_Walkthrough_v<version>.pdf` (the download button points there).

## Backup
Server copies every 10 minutes (`data/backups`), a copy on the owner's device, and a downloadable file. No cloud backup yet. Agent jobs and open proposals are not in the backup file (server copies include them). Bid-document jobs are files in `data/procure-jobs` and are in neither.

## Limits. Read before real use
- **Storage**: SQLite file on one server. Hosting such as Cloud Run does not keep it across restarts. Move to a managed database before real data.
- **Sign-in**: mobile and PIN, no phone verification or PIN reset, no rate limit. Anyone who can open the app can register, and with a model key set can cause model calls.
- **SMS is simulated.** No payments are made.
- Stock "days left", labour rates, unbilled-work estimates and cash outlook are estimates from simple rules; confidence is shown.
- Tax export uses percentages you type. Banking, lending and bankability are outside scope.
- Accounts are management books, not a statutory package: material is expensed on delivery, stock is not valued, there is no year closing or bank reconciliation. A work order's billed amount and a purchase order are dated by when they were entered or delivered.
- Workforce exchange matches by area name; there is no GPS distance. Client view is a screen for staff to show; clients have no sign-in.
- Drawings and compliance are registers; files are not uploaded.
- Translations (11 languages besides English) are AI drafts, cover the main wording only, and need native-speaker review (`docs/translation-review.csv`).
- Not built: grievance officer screen, rating appeals, emergency button, rule packs for minimum wage, welfare-fee ledger, photo upload.
- **Legal**: labour codes, gig and platform worker law and data protection duties need professional review.
