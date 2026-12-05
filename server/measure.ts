// Digital Measurement Book: measured quantities against BOQ items, reviewed by someone other than the measurer.
import type { Router } from 'express';
import type { Db, Doc } from './db.ts';
import { route, own, allow, audit, bad, str, num, date, type Ctx } from './core.ts';
import { byProject } from './construction.ts';
import { rows } from './registers.ts';
import { r2 } from '../shared/rules.ts';

export const VIEW = ['owner', 'manager', 'engineer', 'supervisor', 'accountant', 'auditor'] as const;

export function measurementBook(c: Ctx, pid: string) {
  own(c, 'project', pid);
  const entries = byProject(c, 'measure', pid).sort((a, b) => (a.date + a.at).localeCompare(b.date + b.at));
  const variations = rows(c, 'change', pid).filter((x) => x.status === 'approved');
  const items = byProject(c, 'boq', pid).map((b) => {
    const own_ = entries.filter((e) => e.boqId === b.id);
    const approved = r2(own_.filter((e) => e.status === 'approved').reduce((s, e) => s + e.qty, 0));
    const waiting = r2(own_.filter((e) => ['recorded', 'checked'].includes(e.status)).reduce((s, e) => s + e.qty, 0));
    const extra = r2(own_.reduce((m, e) => Math.max(m, e.variationQty ?? 0), 0));
    return { id: b.id, section: b.section, item: b.item, unit: b.unit, rate: b.rate, boqQty: b.qty, extra, approved, waiting, remaining: r2(b.qty + extra - approved - waiting), value: r2(approved * b.rate) };
  });
  let running = new Map<string, number>();
  const listed = entries.map((e) => {
    const previous = running.get(e.boqId) ?? 0, cumulative = e.status === 'rejected' ? previous : r2(previous + e.qty);
    running.set(e.boqId, cumulative);
    return { ...e, previous, cumulative };
  });
  return { items, entries: listed.reverse(), measuredValue: r2(items.reduce((s, i) => s + i.value, 0)), variations: variations.map((v) => ({ id: v.id, title: v.title, amount: v.amount })) };
}

export function measureRoutes(db: Db, router: Router) {
  const r = route(db, router);
  r.get('/measure/:pid', (c, req) => { allow(c.user, ...VIEW); return measurementBook(c, String(req.params.pid)); });
  r.post('/measure/:pid', (c, req) => {
    allow(c.user, 'owner', 'manager', 'engineer', 'supervisor');
    const pid = String(req.params.pid), b = req.body;
    const book = measurementBook(c, pid);
    const item = book.items.find((i) => i.id === b.boqId) ?? bad('Choose a BOQ item', 404);
    const dim = (v: unknown, label: string) => (v === undefined || v === '' ? null : num(v, label, 0, 1e6));
    const dims = { nos: dim(b.nos, 'Number'), length: dim(b.length, 'Length'), breadth: dim(b.breadth, 'Breadth'), height: dim(b.height, 'Height') };
    const given = Object.values(dims).filter((x) => x !== null) as number[];
    const qty = r2(given.length ? given.reduce((a, x) => a * x, 1) : num(b.qty, 'Quantity', 0, 1e9));
    if (qty <= 0) bad('Quantity must be more than zero');
    // Anything beyond the BOQ quantity needs an approved change order that names the extra quantity.
    let variationId = '', variationQty = item.extra;
    if (qty > item.remaining) {
      const v = book.variations.find((x) => x.id === b.variationId) ?? bad(`Only ${item.remaining} ${item.unit} remains on this BOQ item. Link an approved change order for the extra.`, 409);
      variationId = v.id; variationQty = r2(item.extra + num(b.extraQty, 'Extra quantity allowed by the change order', 0, 1e9));
      if (qty > r2(item.remaining + variationQty - item.extra)) bad('This is more than the BOQ and the variation allow', 409);
    }
    const x = db.put('measure', { org: c.user.org, projectId: pid, boqId: item.id, item: item.item, unit: item.unit, location: str(b.location, 'Location', 160), date: date(b.date, 'Date'), ...dims, qty,
      evidence: String(b.evidence ?? '').trim().slice(0, 300), variationId, variationQty, status: 'recorded', officerId: c.user.id, officer: c.user.name, at: new Date().toISOString() });
    audit(db, c.user, 'measure.recorded', x.id, null, { qty, item: item.item });
    return measurementBook(c, pid);
  });
  r.post('/measure-step', (c, req) => {
    const x = own(c, 'measure', str(req.body.id, 'Entry')) as Doc, to = req.body.to;
    const from: Record<string, string[]> = { checked: ['recorded'], approved: ['checked'], rejected: ['recorded', 'checked'] };
    if (!from[to]?.includes(x.status)) bad('This step is not possible now', 409);
    allow(c.user, ...(to === 'approved' ? ['owner', 'manager'] as const : ['owner', 'manager', 'engineer'] as const));
    if (to !== 'rejected' && x.officerId === c.user.id) bad('Someone other than the person who measured must check and approve', 403);
    if (to === 'checked' && !x.evidence) bad('Add evidence before checking: a photo reference, sketch or joint record', 409);
    const note = String(req.body.note ?? '').slice(0, 200);
    db.put('measure', { ...x, status: to, [to === 'checked' ? 'reviewer' : to === 'approved' ? 'approver' : 'rejectedBy']: c.user.name, note });
    audit(db, c.user, `measure.${to}`, x.id, { status: x.status }, { status: to, note });
    return measurementBook(c, x.projectId);
  });
}
