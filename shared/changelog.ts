// Add an entry here for every release, newest first. The app's What's New page, the tour and the PDF read this.
// `screens` are route names; those screens are marked "Changed" in the tour. A test keeps package.json in step.
export const CHANGELOG: { version: string; date: string; changes: { text: string; screens?: string[] }[] }[] = [
  { version: '3.0', date: '2026-12-05', changes: [
    { text: 'Agent command centre: type or speak a job; a managing agent plans it, specialist agents check records with sources and confidence, and you approve or reject what they propose.', screens: ['command'] },
    { text: 'Agents for every work group, including labour: reads a labour request, plans labour from the schedule, matches workers, chases bookings and checks rates.', screens: ['labourai', 'command'] },
    { text: 'Jobs keep their state, can be paused, resumed and checked again, and never repeat an action already proposed or done.', screens: ['command'] },
    { text: 'New modules: leads, tenders, schedule, drawings, RFIs, work orders, quotations, purchase orders, equipment, quality, safety, changes, cash plan, handover and compliance.', screens: ['lead', 'tender', 'schedule', 'drawings', 'rfis', 'subcontracts', 'quotes', 'orders', 'equipment', 'quality', 'safety', 'changes', 'cashplan', 'handover', 'compliance'] },
    { text: 'Reports: site position, budget, cash flow, client view, lender view and tax export.', screens: ['reports'] },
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
