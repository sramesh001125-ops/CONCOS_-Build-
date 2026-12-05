// Generic records for the modules defined in shared/registers.ts, plus the read-only views built from them.
import type { Router } from 'express';
import type { Db, Doc } from './db.ts';
import { route, own, allow, audit, bad, str, num, date, STAFF, type Ctx } from './core.ts';
import { wagesSummary } from './construction.ts';
import { todayIST } from './stores.ts';
import { REGISTER, READERS, type Register, type RField } from '../shared/registers.ts';
import { addDays } from '../shared/stock.ts';
import { boqTotal, r2 } from '../shared/rules.ts';

export const defOf = (key: unknown): Register => (typeof key === 'string' && Object.hasOwn(REGISTER, key) ? REGISTER[key] : bad('Unknown record type', 404));

const value = (x: RField, v: unknown) => {
  if (x.optional && (v === undefined || v === null || v === '')) return '';
  if (x.options) return x.options.includes(v as string) ? v : bad(`Choose ${x.label}`);
  if (x.type === 'number') return num(v, x.label, 0, x.label.includes('%') ? 100 : 1e11);
  if (x.type === 'date') return date(v, x.label);
  return str(v, x.label, x.type === 'area' ? 2000 : 200);
};

export const rows = (c: Ctx, key: string, projectId?: string): Doc[] =>
  c.db.list(`r_${key}`, c.user.org).filter((x) => !REGISTER[key].project || !projectId || x.projectId === projectId);

export function createRecord(c: Ctx, key: string, projectId: string, body: any): Doc {
  const def = defOf(key);
  allow(c.user, ...(def.write as any));
  if (def.project) own(c, 'project', projectId);
  const data = Object.fromEntries(def.fields.map((x) => [x.k, value(x, body[x.k])]));
  if (data.start && data.end && String(data.end) < String(data.start)) bad('Finish is before start');
  const doc = c.db.put(`r_${key}`, { org: c.user.org, projectId: def.project ? projectId : null, ...data, status: def.start,
    maker: c.user.id, makerName: c.user.name, at: new Date().toISOString() });
  audit(c.db, c.user, `${key}.added`, doc.id, null, data);
  return doc;
}

export function stepsFor(c: Ctx, def: Register, x: Doc) {
  return def.steps.filter((s) => s.from === x.status && s.roles.includes(c.user.role) && !(s.notMaker && x.maker === c.user.id))
    // A failed quality check has to be fixed before it can be verified.
    .filter((s) => !(def.key === 'quality' && s.from === 'open' && s.to === 'verified' && x.result === 'Fail'));
}

export const cashFlow = (c: Ctx, projectId: string) => {
  const project = own(c, 'project', projectId);
  const t = todayIST();
  const items = rows(c, 'cash', projectId).filter((x) => x.status === 'expected');
  const wagesDue = r2(wagesSummary(c).reduce((s, w) => s + Math.max(0, w.due), 0));
  const windows = [30, 60, 90].map((days) => {
    const upto = addDays(t, days);
    const sum = (d: string) => r2(items.filter((x) => x.direction === d && x.due <= upto).reduce((s, x) => s + x.amount, 0));
    const inflow = sum('Receipt'), outflow = r2(sum('Payment') + wagesDue);
    return { days, inflow, outflow, net: r2(inflow - outflow) };
  });
  const bills = c.db.list('bill', c.user.org).filter((b) => b.projectId === projectId);
  const changes = rows(c, 'change', projectId).filter((x) => x.status === 'approved').reduce((s, x) => s + x.amount, 0);
  const boq = boqTotal(c.db.list('boq', c.user.org).filter((b) => b.projectId === projectId) as any);
  return { contract: project.value, approvedChanges: changes, revisedContract: r2(project.value + changes), boq,
    billed: bills.reduce((m, b) => Math.max(m, b.workToDate), 0), wagesDue, windows };
};

export function projectReport(c: Ctx, projectId: string) {
  const project = own(c, 'project', projectId);
  const money = cashFlow(c, projectId);
  const count = (key: string, test: (x: Doc) => boolean) => rows(c, key, projectId).filter(test).length;
  const tasks = rows(c, 'task', projectId);
  const progress = tasks.length ? r2(tasks.reduce((s, x) => s + Number(x.progress), 0) / tasks.length) : null;
  const handover = rows(c, 'handover', projectId);
  const compliance = rows(c, 'compliance').filter((x) => x.status === 'valid');
  const site = {
    'Average activity progress %': progress ?? 'no activities',
    'Open RFIs and submittals': count('rfi', (x) => x.status === 'open'),
    'Failed checks not verified': count('quality', (x) => x.result === 'Fail' && x.status !== 'verified'),
    'Open safety incidents': count('safety', (x) => x.status === 'open' && ['Incident', 'Near miss'].includes(x.type)),
    'Daily reports': c.db.list('dpr', c.user.org).filter((x) => x.projectId === projectId).length,
  };
  return {
    project: { name: project.name, client: project.client, site: project.site, start: project.start, end: project.end },
    site,
    // What a client may see: progress and handover, no costs or wages.
    client: { progress, handover: handover.map((x) => ({ item: x.item, status: x.status })), lastReports: c.db.list('dpr', c.user.org).filter((x) => x.projectId === projectId).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map((x) => ({ date: x.date, note: x.note })) },
    money: ['owner', 'manager', 'accountant', 'auditor'].includes(c.user.role) ? money : null,
    // Facts a lender asks for, from records only. It is not a credit rating.
    lender: ['owner', 'accountant', 'auditor'].includes(c.user.role) ? {
      'Revised contract (Rs)': money.revisedContract, 'Billed to date (Rs)': money.billed,
      'Billed % of contract': money.revisedContract ? r2((money.billed / money.revisedContract) * 100) : 0,
      'Physical progress %': progress ?? 'no activities', '90-day net cash (Rs)': money.windows[2].net,
      'Valid compliance records': compliance.filter((x) => x.validTill >= todayIST()).length, 'Expired compliance records': compliance.filter((x) => x.validTill < todayIST()).length,
    } : null,
  };
}

export function registerRoutes(db: Db, router: Router) {
  const r = route(db, router);
  const list = (c: Ctx, key: string, pid: string) => {
    const def = defOf(key);
    allow(c.user, ...(READERS(def) as any));
    if (def.project) own(c, 'project', pid);
    return rows(c, key, pid).sort((a, b) => b.at.localeCompare(a.at))
      .map((x) => ({ ...x, next: stepsFor(c, def, x).map((s) => ({ to: s.to, label: s.label })), canEdit: def.write.includes(c.user.role) }));
  };
  r.get('/reg/:key/:pid', (c, req) => list(c, String(req.params.key), String(req.params.pid)));
  r.post('/reg/:key/:pid', (c, req) => { createRecord(c, String(req.params.key), String(req.params.pid), req.body); return list(c, String(req.params.key), String(req.params.pid)); });
  r.post('/reg-step', (c, req) => {
    const def = defOf(req.body.key);
    const x = own(c, `r_${def.key}`, req.body.id);
    const step = stepsFor(c, def, x).find((s) => s.to === req.body.to) ?? bad('This step is not allowed for you now', 403);
    const needs = (step as any).needs;
    if (needs && !x[needs]) bad('Fill the answer first');
    db.put(`r_${def.key}`, { ...x, status: (step as any).to, [`${(step as any).to}By`]: c.user.name });
    audit(db, c.user, `${def.key}.${(step as any).to}`, x.id, { status: x.status }, { status: (step as any).to });
    return list(c, def.key, x.projectId ?? '-');
  });
  r.post('/reg-edit', (c, req) => {
    const def = defOf(req.body.key);
    allow(c.user, ...(def.write as any));
    const x = own(c, `r_${def.key}`, req.body.id);
    const field = def.fields.find((f) => f.k === req.body.field && f.editable) ?? bad('This field cannot be changed');
    // Anything approved is locked, except progress-type fields on work already under way.
    if (['tender', 'subcontract'].includes(def.key) && x.status !== 'draft' && (field as RField).k !== 'billed') bad('Approved records are locked', 409);
    const v = value(field as RField, req.body.value);
    db.put(`r_${def.key}`, { ...x, [(field as RField).k]: v, ...(def.key === 'tender' ? { maker: c.user.id, makerName: c.user.name } : {}) });
    audit(db, c.user, `${def.key}.changed`, x.id, { [(field as RField).k]: x[(field as RField).k] }, { [(field as RField).k]: v });
    return list(c, def.key, x.projectId ?? '-');
  });
  r.get('/report/:pid', (c, req) => { allow(c.user, ...STAFF); return projectReport(c, String(req.params.pid)); });
  r.get('/tax-export/:pid', (c, req) => {
    allow(c.user, 'owner', 'accountant', 'auditor');
    own(c, 'project', String(req.params.pid));
    // Rates are the ones the accountant typed. No tax law is applied or assumed.
    return rows(c, 'cash', String(req.params.pid)).map((x) => ({ date: x.due, direction: x.direction, party: x.party, amount: x.amount, gstPct: x.gstPct || 0,
      gst: r2((x.amount * (Number(x.gstPct) || 0)) / 100), tdsPct: x.tdsPct || 0, tds: r2((x.amount * (Number(x.tdsPct) || 0)) / 100), status: x.status }));
  });
}
