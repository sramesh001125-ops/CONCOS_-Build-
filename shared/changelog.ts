// Add an entry here for every release, newest first. The app's What's New page, the tour and the PDF read this.
// `screens` are route names; those screens are marked "Changed" in the tour. A test keeps package.json in step.
export const CHANGELOG: { version: string; date: string; changes: { text: string; screens?: string[] }[] }[] = [
  { version: '4.3', date: '2026-12-06', changes: [
    { text: 'The product is now called ConCOS (Comprehensive Integrated Construction Operating System and Employment Platform). Names, logo, backup files and PDFs use the new name. Old backup files still restore. Technical identifiers such as the result schema id keep their earlier form so existing connections are not broken.', screens: ['hero'] },
  ] },
  { version: '4.2', date: '2026-12-06', changes: [
    { text: 'MCP interoperability verified with the official MCP SDK client and the official MCP Inspector: 32 checks, including discovery of all eight specialist tools, schema validation of every result, refusal without a token and refusal of a worker account. Amber has not connected.', screens: ['agents'] },
    { text: 'Output schema is also served through MCP itself, and GET /api/mcp-info states the endpoint, transport and sign-in needs. A downloadable MCP integration guide for Kaya\'s technical team is on the Agentic AI screen.', screens: ['agents'] },
    { text: 'Verification conflicts now carry the document lines behind them, so every finding has a source.' },
  ] },
  { version: '4.1', date: '2026-12-06', changes: [
    { text: 'Eight procurement specialists can each be called on their own over MCP (bid package analysis, bid levelling, specification compliance, vendor pre-qualification, delivery risk, material requirements, independent verification, procurement plan). Every result has one published JSON schema and is checked against it.' },
    { text: 'Material requirements for a 7, 14 or 30 day horizon, with safety stock, approved indents not yet received, order-by date and what is missing.', screens: ['procureplan'] },
    { text: 'Owner button on Bid documents to measure model cost and time, shown as blocked when no model key is set.', screens: ['docs'] },
  ] },
  { version: '4.0', date: '2026-12-06', changes: [
    { text: 'Wage payments: UPI and bank preferences, payment instructions, batches with approval, records, worker acknowledgement and failure, with the accounting entries. No money is moved by the app.', screens: ['payments', 'mypay', 'accounts'] },
    { text: 'Digital Labour Addas, daily availability that expires, mastri booking authority with limits, and separate consent for attendance and wages.', screens: ['addas', 'rozgar', 'search'] },
    { text: 'Project position replaces the misleading budget variance: contract, budget, actual, committed, to complete and margin.', screens: ['accounts'] },
    { text: 'Procurement plan and a digital Measurement Book. A running bill cannot exceed approved measurements.', screens: ['procureplan', 'measure', 'finance'] },
    { text: 'Supplier desk, supplier directory, and client and consultant access to a shared project.', screens: ['suppliers', 'access'] },
    { text: 'Site photos, warranties, maintenance and environment records.', screens: ['dpr', 'warranty', 'service', 'environment'] },
    { text: 'PIN change, recovery code, owner reset and request limits. Optional PostgreSQL permanent storage.', screens: ['security', 'backup'] },
    { text: 'More MCP tools, and a visible capabilities and limitations register.', screens: ['limits'] },
  ] },
  { version: '3.3', date: '2026-12-06', changes: [
    { text: 'Banking, lender and credit readiness items are removed. Four divisions: construction, workforce exchange, supply chain and stores, accounts and cash flow.', screens: ['', 'p', 'reports'] },
    { text: 'New Accounts and cash flow screen: entries from existing records without retyping, categories, vouchers, receivables, payables, budget, forecast, profit, trial balance, balance sheet, tax records and checks.', screens: ['accounts'] },
    { text: 'Running bills are now certified by an owner or manager before they count as income.', screens: ['finance'] },
    { text: 'Two-way workforce exchange: job search with filters and saved jobs; employer search for individuals, mastris and teams, shortlist and work offers with terms.', screens: ['rozgar', 'search', 'bookings', 'post'] },
    { text: 'Employment and Workforce Exchange completed: full work profile with availability calendar and consent, distance, wage, type and outstation search, saved searches with alerts, and written terms both sides accept.', screens: ['myprofile', 'rozgar', 'post'] },
    { text: 'Find and recruit workforce: vacancies, shortages, matching with reasons, applications, shortlists, comparison, bulk and whole-team offers, wage commitments and AI workforce planning.', screens: ['recruit', 'search'] },
    { text: 'Mastri workspace: team invitations that each worker must accept, labour quotations and team bookings. Earnings screen for attendance, wages recorded and money due.', screens: ['mastri', 'earnings', 'assist'] },
    { text: 'In-app notifications with opt-out, complaint answers and appeal, and links from a confirmed booking to the project register, attendance and wages.', screens: ['messages', 'bookings', 'workers'] },
  ] },
  { version: '3.2', date: '2026-12-05', changes: [
    { text: 'Twelve languages: English, Hindi, Telugu, Tamil, Malayalam, Kannada, Marathi, Bengali, Gujarati, Punjabi, Odia and Urdu (right to left). The choice is remembered.', screens: [''] },
    { text: 'Translations are AI drafts, not professionally reviewed, and cover the main wording. A review sheet for native speakers is included.', screens: [''] },
    { text: 'The endorsement now reads A RaMYOS Initiative.', screens: [''] },
    { text: 'Shorter first screen on phones, so the stakeholder choices appear sooner.', screens: [''] },
  ] },
  { version: '3.1', date: '2026-12-05', changes: [
    { text: 'New visual identity: logo, colours, fonts, icons, start-up screen, light and dark themes.', screens: [''] },
    { text: 'New public page: stakeholders, construction lifecycle, AI agents, enterprise management, employment and a fictional-data sample you can explore.', screens: ['', 'p'] },
    { text: 'A separate first screen for company, home builder, worker and hirer, built from your own records.', screens: [''] },
    { text: 'Sidebar on computers, bottom bar on phones, breadcrumbs, screen search and an approval centre.', screens: ['approvals'] },
    { text: 'Agent command centre redesigned: execution plan, independent audit, proposed actions, job history and a confirmation before approval.', screens: ['command'] },
    { text: 'Search and status filters on lists, and a timeline chart on the schedule.', screens: ['schedule'] },
    { text: 'Walkthrough PDF: a ready copy downloads at once; a fresh one checks every screenshot, covers phone and computer, and the slideshow for video is optional. Fixes blank pages.', screens: ['tour', 'help'] },
  ] },
  { version: '3.0', date: '2026-12-05', changes: [
    { text: 'Agent command centre: type or speak a job; a managing agent plans it, specialist agents check records with sources and confidence, and you approve or reject what they propose.', screens: ['command'] },
    { text: 'Agents for every work group, including labour: reads a labour request, plans labour from the schedule, matches workers, chases bookings and checks rates.', screens: ['labourai', 'command'] },
    { text: 'Jobs keep their state, can be paused, resumed and checked again, and never repeat an action already proposed or done.', screens: ['command'] },
    { text: 'New modules: leads, tenders, schedule, drawings, RFIs, work orders, quotations, purchase orders, equipment, quality, safety, changes, cash plan, handover and compliance.', screens: ['lead', 'tender', 'schedule', 'drawings', 'rfis', 'subcontracts', 'quotes', 'orders', 'equipment', 'quality', 'safety', 'changes', 'cashplan', 'handover', 'compliance'] },
    { text: 'Reports: site position, budget, cash flow, client view and tax export.', screens: ['reports'] },
    { text: 'Bid documents: four specialists read bid files and cite file and line.', screens: ['docs'] },
    { text: 'Agent map, a panel to run the right agent from each work screen, and an MCP server for other software.', screens: ['agentmap'] },
  ] },
  { version: '2.0', date: '2026-12-05', changes: [
    { text: 'New Stores module: material list with units, indent, receipt, issue, return, correction, daily register and CSV.', screens: ['stores'] },
    { text: 'Every stock entry needs two confirmations, by the store in-charge and the manager, each with their own practice-SMS code.', screens: ['stores', 'messages'] },
    { text: 'Stock agent: how long material will last from recent use or building size, suggested indent quantity and wastage warning.', screens: ['stores', 'agents'] },
    { text: 'Automatic backup: server copies, a copy on the owner\'s device, backup file and restore.', screens: ['backup'] },
    { text: 'New start button for someone building their own house.', screens: [''] },
  ] },
  { version: '1.3', date: '2026-12-05', changes: [
    { text: 'PDF walkthrough shows progress, can be cancelled cleanly, and has Download and Share buttons. Fixes the "Could not make the PDF" error.', screens: ['help'] },
  ] },
  { version: '1.2', date: '2026-12-05', changes: [
    { text: 'Walkthrough is made by the app itself: auto-play tour for video recording, and a PDF made on demand from invented sample data.', screens: ['help'] },
    { text: "New What's New page listing the changes in every version.", screens: ['whatsnew'] },
  ] },
  { version: '1.1', date: '2026-12-05', changes: [
    { text: 'Side menu, Back button, modules and agents in seven groups.' },
    { text: 'Large start buttons, a hint on each work screen, forms behind the plus button, no pop-up questions.' },
  ] },
  { version: '1.0', date: '2026-12-05', changes: [{ text: 'First build: projects, BOQ, attendance, wages, labour exchange, procurement and finance previews, audit log.' }] },
];
export const VERSION = CHANGELOG[0].version;
export const changed = (route: string) => CHANGELOG[0].changes.some((c) => c.screens?.includes(route));
