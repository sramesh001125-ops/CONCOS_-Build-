import { jsPDF } from 'jspdf';
export const VERSION = '1.0';
const G: [string, string[]][] = [
  ['Getting started', ['Construction company: choose Sign in, then Register, and create the company. The creator is the owner.', 'Workers, mastris and homeowners register separately with mobile and PIN.']],
  ['Construction', ['Team: owner adds supervisor, accountant and others.', 'Projects: add client, site, dates, value and industry template.', 'BOQ: add items or paste rows from Excel; export CSV.', 'Workers and Attendance: supervisor enters; entries queue on the phone when offline.', 'Wages: owner or manager approves; approved entries lock. Record payments already made.', 'Wage rule: hourly = daily rate / 8; overtime = 2 x hourly; late hours deducted at hourly.']],
  ['Labour employment', ['Post work or search workers, then send a request. Workers can also apply.', 'A booking is confirmed only when the other side accepts.', 'The hirer gives the start code to the worker on arrival.', 'SMS is simulated: use Messages to reply 1 or 2.']],
  ['Preview features', ['Material need, vendor checks, bid levelling, milestones, running bills, ledger and daily report are early versions.']],
  ['Before real use', ['Do not enter real personal or money data until hosting, permanent storage, backups, privacy and labour law points are checked.', 'No real payment or SMS is made by this app.']],
];
export function downloadGuide() {
  const d = new jsPDF(); let y = 18;
  const line = (s: string, size = 11, bold = false) => { d.setFont('helvetica', bold ? 'bold' : 'normal'); d.setFontSize(size); for (const l of d.splitTextToSize(s, 180)) { if (y > 280) { d.addPage(); y = 18; } d.text(l, 15, y); y += size * 0.52; } y += 2; };
  line(`RaMYOS BuildCOSE - User Guide v${VERSION}`, 16, true);
  for (const [h, items] of G) { y += 3; line(h, 13, true); items.forEach((i) => line('- ' + i)); }
  d.save(`BuildCOSE_Guide_v${VERSION}.pdf`);
}
