// Add an entry here for every release, newest first. The app's What's New page, the tour and the PDF read this.
// `screens` are route names; those screens are marked "Changed" in the tour. A test keeps package.json in step.
export const CHANGELOG: { version: string; date: string; changes: { text: string; screens?: string[] }[] }[] = [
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
