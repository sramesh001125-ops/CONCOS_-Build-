import type { Router } from 'express';
import type { Db, Doc } from './db.ts';
import { route, own, allow, audit, bad, str, num, date, phone, pinOf, hashPin, STAFF, type Ctx } from './core.ts';
import { publicUser, findByPhone } from './auth.ts';
import { notify } from './notices.ts';
import { wageFor, boqTotal, r2 } from '../shared/rules.ts';
import { SKILLS, TEMPLATES } from '../shared/catalog.ts';

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',' || ch === '\t') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
// Stops spreadsheet formula injection on export.
const csvCell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };

export const byProject = (c: Ctx, kind: string, projectId: unknown) => {
  own(c, 'project', projectId);
  return c.db.list(kind, c.user.org).filter((x) => x.projectId === projectId);
};

export function wagesSummary(c: Ctx) {
  const att = c.db.list('attendance', c.user.org);
  const pays = c.db.list('payment', c.user.org);
  return c.db.list('worker', c.user.org).map((w) => {
    const mine = att.filter((a) => a.workerId === w.id);
    const approved = r2(mine.filter((a) => a.approved).reduce((s, a) => s + a.wage, 0));
    const pending = r2(mine.filter((a) => !a.approved).reduce((s, a) => s + a.wage, 0));
    const paid = r2(pays.filter((p) => p.workerId === w.id).reduce((s, p) => s + p.amount, 0));
    return { workerId: w.id, name: w.name, approved, pending, paid, due: r2(approved - paid) };
  });
}

export function constructionRoutes(db: Db, router: Router) {
  const r = route(db, router);
  r.get('/me', (c) => ({ user: publicUser(c.user), org: db.get('org', c.user.org)?.name ?? null }));

  r.get('/team', (c) => { allow(c.user, 'owner', 'manager', 'auditor'); return db.list('user', c.user.org).map(publicUser); });
  r.post('/team', (c, req) => {
    allow(c.user, 'owner');
    const b = req.body;
    const role = ['manager', 'engineer', 'supervisor', 'storekeeper', 'accountant', 'auditor'].includes(b.role) ? b.role : bad('Invalid role');
    const p = phone(b.phone);
    if (findByPhone(db, p)) bad('This mobile number is already registered', 409);
    const u = db.put('user', { org: c.user.org, role, name: str(b.name, 'Name', 80), phone: p, pin: hashPin(pinOf(b.pin)) });
    audit(db, c.user, 'user.created', u.id, null, { role });
    return publicUser(u);
  });

  r.get('/projects', (c) => { allow(c.user, ...STAFF); return db.list('project', c.user.org); });
  r.post('/projects', (c, req) => {
    allow(c.user, 'owner', 'manager');
    const b = req.body;
    const start = date(b.start, 'Start date'), end = date(b.end, 'End date');
    if (end < start) bad('End date is before start date');
    const template = TEMPLATES.find((t) => t.name === b.template) ?? bad('Choose a template');
    const p = db.put('project', { org: c.user.org, name: str(b.name, 'Project name', 100), client: str(b.client, 'Client', 100),
      site: str(b.site, 'Site', 120), start, end, value: num(b.value, 'Contract value'), template: (template as any).name, sections: (template as any).sections });
    audit(db, c.user, 'project.created', p.id, null, p);
    return p;
  });

  const itemFrom = (b: any) => ({ section: str(b.section, 'Section', 80), item: str(b.item, 'Item', 200), unit: str(b.unit, 'Unit', 20), qty: num(b.qty, 'Quantity'), rate: num(b.rate, 'Rate') });
  const boq = (c: Ctx, pid: unknown) => { const items = byProject(c, 'boq', pid); return { items, total: boqTotal(items as any) }; };
  r.get('/boq/:pid', (c, req) => { allow(c.user, ...STAFF); return boq(c, req.params.pid); });
  r.post('/boq/:pid', (c, req) => {
    allow(c.user, 'owner', 'manager', 'engineer');
    own(c, 'project', req.params.pid);
    const x = db.put('boq', { org: c.user.org, projectId: req.params.pid, ...itemFrom(req.body) });
    audit(db, c.user, 'boq.added', x.id, null, x);
    return boq(c, req.params.pid);
  });
  // All rows valid or nothing is saved.
  r.post('/boq/:pid/import', (c, req) => {
    allow(c.user, 'owner', 'manager', 'engineer');
    own(c, 'project', req.params.pid);
    const rows = parseCsv(str(req.body.csv, 'CSV text', 500_000));
    if (rows[0]?.[0]?.trim().toLowerCase() === 'section') rows.shift();
    if (!rows.length || rows.length > 2000) bad('Provide 1 to 2000 rows');
    const errors: string[] = [], good: any[] = [];
    rows.forEach((x, i) => {
      try { good.push(itemFrom({ section: x[0], item: x[1], unit: x[2], qty: x[3]?.trim(), rate: x[4]?.trim() })); }
      catch (e: any) { errors.push(`Row ${i + 1}: ${e.message}`); }
    });
    if (errors.length) return { imported: 0, errors };
    good.forEach((g) => db.put('boq', { org: c.user.org, projectId: req.params.pid, ...g }));
    audit(db, c.user, 'boq.imported', String(req.params.pid), null, { rows: good.length });
    return { imported: good.length, errors: [] };
  });
  r.get('/boq/:pid/export', (c, req) => {
    allow(c.user, ...STAFF);
    const { items, total } = boq(c, req.params.pid);
    const lines = [['Section', 'Item', 'Unit', 'Quantity', 'Rate', 'Amount'], ...items.map((i) => [i.section, i.item, i.unit, i.qty, i.rate, r2(i.qty * i.rate)]), ['', 'TOTAL', '', '', '', total]];
    return { csv: lines.map((l) => l.map(csvCell).join(',')).join('\n') };
  });

  r.get('/workers', (c) => { allow(c.user, ...STAFF); return db.list('worker', c.user.org); });
  r.post('/workers', (c, req) => {
    allow(c.user, 'owner', 'manager', 'supervisor');
    const b = req.body, p = phone(b.phone);
    if (db.list('worker', c.user.org).some((w) => w.phone === p)) bad('Worker with this mobile already exists', 409);
    if (!SKILLS.includes(b.skill)) bad('Choose a skill');
    const w = db.put('worker', { org: c.user.org, name: str(b.name, 'Name', 80), phone: p, skill: b.skill, rate: num(b.rate, 'Daily rate', 1, 100000), mastri: String(b.mastri ?? '').slice(0, 80) });
    audit(db, c.user, 'worker.added', w.id, null, w);
    return w;
  });

  r.get('/attendance/:pid/:date', (c, req) => { allow(c.user, ...STAFF); return byProject(c, 'attendance', req.params.pid).filter((a) => a.date === req.params.date); });
  // Idempotent: one record per project, worker and date. baseVersion detects edits made by someone else.
  r.post('/attendance', (c, req) => {
    allow(c.user, 'owner', 'manager', 'supervisor');
    const b = req.body;
    const project = own(c, 'project', b.projectId), worker = own(c, 'worker', b.workerId);
    const day = date(b.date);
    if (day > new Date(Date.now() + 14 * 3600e3).toISOString().slice(0, 10)) bad('Attendance cannot be for a future date');
    if (!['present', 'half', 'absent'].includes(b.status)) bad('Invalid status');
    const late = num(b.late ?? 0, 'Late hours', 0, 8), ot = num(b.ot ?? 0, 'Overtime hours', 0, 12);
    if (b.status === 'absent' && (late || ot)) bad('Absent entries cannot have late or overtime hours');
    const id = `${project.id}_${worker.id}_${day}`;
    const prev = db.get('attendance', id);
    if (prev) {
      if (prev.status === b.status && prev.late === late && prev.ot === ot) return prev;
      if (prev.approved) bad('Approved record is locked', 409);
      if (b.baseVersion !== prev.version) bad('Conflict: this entry was changed by someone else. Reload and check.', 409);
    }
    const rate = prev?.rate ?? worker.rate;
    const a = db.put('attendance', { id, org: c.user.org, projectId: project.id, workerId: worker.id, date: day, status: b.status, late, ot, rate,
      wage: wageFor(rate, b.status, late, ot), approved: false, enteredBy: c.user.id });
    audit(db, c.user, prev ? 'attendance.changed' : 'attendance.entered', id, prev, a);
    if (worker.linkedUser) notify(db, worker.linkedUser, `Attendance recorded for ${day}: ${b.status}.`, 'earnings');
    return a;
  });
  r.get('/pending', (c) => { allow(c.user, ...STAFF); return db.list('attendance', c.user.org).filter((a) => !a.approved); });
  r.post('/attendance/approve', (c, req) => {
    allow(c.user, 'owner', 'manager');
    const items: { id: string; version: number }[] = Array.isArray(req.body.items) ? req.body.items : bad('Nothing to approve');
    // Check everything first so a stale list approves nothing.
    const found = items.map((i) => { const a = own(c, 'attendance', i.id); if (a.version !== i.version) bad('Records changed after you viewed them. Reload.', 409); return a; });
    found.forEach((a) => { if (!a.approved) { db.put('attendance', { ...a, approved: true, approvedBy: c.user.id } as Doc); audit(db, c.user, 'attendance.approved', a.id, a, { approved: true }); } });
    return { approved: found.length };
  });

  r.get('/wages', (c) => { allow(c.user, 'owner', 'manager', 'accountant', 'auditor', 'supervisor'); return wagesSummary(c); });
  r.post('/payments', (c, req) => {
    allow(c.user, 'owner', 'accountant');
    const b = req.body, id = `${c.user.org}_${str(b.requestId, 'Request id', 60)}`;
    const dup = db.get('payment', id);
    if (dup) return dup;
    const w = own(c, 'worker', b.workerId), amount = r2(num(b.amount, 'Amount', 0.01));
    const due = wagesSummary(c).find((x) => x.workerId === w.id)!.due;
    if (amount > due) bad(`Amount is more than wages due (Rs ${due})`);
    const p = db.put('payment', { id, org: c.user.org, workerId: w.id, amount, at: new Date().toISOString() });
    audit(db, c.user, 'wage.paid.recorded', p.id, null, p);
    if (w.linkedUser) notify(db, w.linkedUser, `Wage payment of Rs ${amount} recorded by the employer.`, 'earnings');
    return p;
  });

  r.get('/audit', (c) => { allow(c.user, 'owner', 'auditor'); return db.list('audit', c.user.org).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200); });
}
