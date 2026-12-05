# RaMYOS BuildCOSE: Construction Operating System and Employment

**From Tender to Handover. From Site to Balance Sheet.** Version 2.0

Team: S Ramesh, Shanti Kiran

## Run
    npm install
    npm run dev      # http://localhost:3000
    npm test         # acceptance tests
    npm run build && npm start

Node 20 or later. No external database or API key is needed.

## Google AI Studio
Build mode > Add files (+) > Import from GitHub > choose this repository. Connect the GitHub tab so changes sync both ways.
If AI Studio proposes rewriting the server or the business rules, decline and keep `server/` and `shared/` as they are.

## Finding your way
Sidebar (menu button on phones), Back button on every page, modules and agents in seven groups.
Walkthrough: Help → Walkthrough plays every screen for video recording, or makes the PDF. It uses separate sample data.
For each release add an entry to `shared/changelog.ts` and set the same version in `package.json`.

## First use
1. Sign in > Construction company: create the company (you are the owner).
2. Team: add a supervisor. Projects: add a project. BOQ, Workers, Attendance, Wages.
3. In another browser, register a Worker or Homeowner to try the labour exchange.

## Stores
1. Team: add a storekeeper. 2. Stores > People and settings: choose store in-charge and manager, area in sq ft.
3. Return / correct > Opening stock. 4. Indent > approve. 5. Receive. 6. Issue / use.
7. Each stock entry waits in Confirm until both persons enter their own code (see Messages; practice SMS only).

Figures per square foot are starting estimates and must be replaced with the project's own.

## Backup
Server copies every 10 minutes (in `data/backups`), a copy on the owner's device, and a downloadable file. No cloud backup yet.

## What works
See the status on each module and agent on the home page (list in `shared/catalog.ts`).
- Working: roles, projects, BOQ with paste/CSV import, workers, attendance (with offline queue), wages approval and payment records, labour exchange, audit log, rule-based checking agents.
- Preview: material need, vendor checks, bid levelling, milestones, running bills, ledger, daily report.
- Planned: everything else.

## Not yet done. Read before real use
- **Storage**: a SQLite file on the server. Cloud hosting such as Cloud Run does not keep it across restarts, and it supports one server instance only. Move to a managed database before real data.
- **Sign-in**: mobile and PIN, no phone verification, no PIN reset. Anyone who can open the app can register. Hirer accounts can see available workers' names, skills, area and rate.
- **SMS is simulated.** No payments are made; they are only recorded.
- **Offline** covers queuing attendance on an already open page. The app does not load without a connection.
- **Languages**: Telugu and Hindi cover navigation and main worker labels only, and need native-speaker checking.
- Not built: grievance officer screen, rating appeals, emergency button, work-details sharing, minimum-wage rule packs, own-data deletion, welfare reminders, platform welfare-fee ledger, MCP server, Gemini features.
- **Legal**: labour codes, Telangana gig and platform worker law, and data protection duties need professional review.
