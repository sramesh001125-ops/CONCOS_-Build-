import type { Router } from 'express';
import type { Db, Doc } from './db.ts';
import { route, own, allow, audit, bad, str, num, date, STAFF, type Ctx } from './core.ts';
import { byProject } from './construction.ts';
import { orderQty, levelBids, raBill, checkMilestones, checkEntry, r2 } from '../shared/rules.ts';

export function vendorVerdict(checks: Record<string, { result: string; evidence: string }>) {
  const list = Object.values(checks);
  if (list.some((x) => x.result === 'no')) return 'fail';
  return list.every((x) => x.result === 'yes' && x.evidence.trim()) ? 'pass' : 'flag';
}

export function operationsRoutes(db: Db, router: Router) {
  const r = route(db, router);
  const stockView = (c: Ctx, pid: unknown) => byProject(c, 'stock', pid).map((s) => ({ ...s, toOrder: orderQty(s.required, s.onHand, s.inTransit) }));
  r.get('/stock/:pid', (c, req) => { allow(c.user, ...STAFF); return stockView(c, req.params.pid); });
  r.post('/stock/:pid', (c, req) => {
    allow(c.user, 'owner', 'manager', 'engineer', 'storekeeper');
    own(c, 'project', req.params.pid);
    const b = req.body, name = str(b.name, 'Material', 80);
    const x = db.put('stock', { id: `${req.params.pid}_${name.toLowerCase()}`, org: c.user.org, projectId: req.params.pid, name, unit: str(b.unit, 'Unit', 20),
      required: num(b.required, 'Required'), onHand: num(b.onHand, 'On hand'), inTransit: num(b.inTransit, 'In transit') });
    audit(db, c.user, 'stock.set', x.id, null, x);
    return stockView(c, req.params.pid);
  });

  r.get('/vendors', (c) => { allow(c.user, ...STAFF); return db.list('vendor', c.user.org); });
  r.post('/vendors', (c, req) => {
    allow(c.user, 'owner', 'manager', 'accountant');
    const checks: Record<string, { result: string; evidence: string }> = {};
    for (const k of ['licence', 'tax', 'safety', 'finance', 'legal']) {
      const x = req.body.checks?.[k] ?? {};
      checks[k] = { result: ['yes', 'no'].includes(x.result) ? x.result : 'unknown', evidence: String(x.evidence ?? '').slice(0, 300) };
    }
    const v = db.put('vendor', { org: c.user.org, name: str(req.body.name, 'Vendor name', 100), checks, verdict: vendorVerdict(checks) });
    audit(db, c.user, 'vendor.assessed', v.id, null, v);
    return v;
  });
  r.post('/bids/level', (c, req) => {
    allow(c.user, ...STAFF);
    const bids = Array.isArray(req.body.bids) ? req.body.bids.slice(0, 20) : bad('Add bids');
    const clean = (bids as any[]).map((b) => ({ vendor: str(b.vendor, 'Vendor', 100), amount: num(b.amount, 'Bid amount', 1),
      exclusions: (b.exclusions ?? []).map((e: any) => ({ item: str(e.item, 'Excluded item', 100), cost: e.cost === null || e.cost === '' || e.cost === undefined ? null : num(e.cost, 'Exclusion cost') })) }));
    return { agent: 12, ...levelBids(clean) };
  });

  r.get('/milestones/:pid', (c, req) => { allow(c.user, 'owner', 'manager', 'accountant', 'auditor'); return db.get('milestones', `ms_${own(c, 'project', req.params.pid).id}`)?.list ?? []; });
  r.post('/milestones/:pid', (c, req) => {
    allow(c.user, 'owner', 'accountant');
    const p = own(c, 'project', req.params.pid);
    const list = (Array.isArray(req.body.list) ? req.body.list : []).map((m: any) => ({ name: str(m.name, 'Milestone', 100), pct: num(m.pct, 'Percent', 0, 100) }));
    const check = checkMilestones(list);
    if (!check.ok) bad(`Milestones total ${check.total}%. They must total exactly 100%.`);
    db.put('milestones', { id: `ms_${p.id}`, org: c.user.org, list });
    audit(db, c.user, 'milestones.set', p.id, null, list);
    return list.map((m: any) => ({ ...m, amount: r2((p.value * m.pct) / 100) }));
  });

  r.get('/bills/:pid', (c, req) => { allow(c.user, 'owner', 'manager', 'accountant', 'auditor'); return byProject(c, 'bill', req.params.pid); });
  r.post('/bills/:pid', (c, req) => {
    allow(c.user, 'owner', 'accountant');
    const prior = byProject(c, 'bill', req.params.pid);
    const previous = prior.reduce((m, b) => Math.max(m, b.workToDate), 0);
    const workToDate = num(req.body.workToDate, 'Work done to date');
    const calc = raBill(workToDate, previous, num(req.body.retentionPct ?? 5, 'Retention %', 0, 100), num(req.body.advanceRecovery ?? 0, 'Advance recovery'));
    if (calc.current === 0) bad('No new work to bill');
    const bill = db.put('bill', { org: c.user.org, projectId: req.params.pid, number: prior.length + 1, workToDate, previous, ...calc, status: 'draft' });
    audit(db, c.user, 'bill.drafted', bill.id, null, bill);
    return bill;
  });

  const ledger = (c: Ctx) => {
    const entries = db.list('entry', c.user.org);
    const balances: Record<string, number> = {};
    entries.forEach((e) => e.lines.forEach((l: any) => { balances[l.account] = r2((balances[l.account] ?? 0) + l.debit - l.credit); }));
    return { entries, balances };
  };
  r.get('/ledger', (c) => { allow(c.user, 'owner', 'accountant', 'auditor'); return ledger(c); });
  r.post('/ledger', (c, req) => {
    allow(c.user, 'owner', 'accountant');
    const lines = (Array.isArray(req.body.lines) ? req.body.lines : []).map((l: any) => ({ account: str(l.account, 'Account', 60), debit: r2(num(l.debit || 0, 'Debit')), credit: r2(num(l.credit || 0, 'Credit')) }));
    if (!checkEntry(lines).ok) bad('Debits must equal credits, with one side per line');
    const e = db.put('entry', { org: c.user.org, date: date(req.body.date), memo: str(req.body.memo, 'Narration', 200), lines, reversalOf: null });
    audit(db, c.user, 'ledger.posted', e.id, null, e);
    return ledger(c);
  });
  r.post('/ledger/reverse', (c, req) => {
    allow(c.user, 'owner', 'accountant');
    const e = own(c, 'entry', req.body.id);
    if (e.reversalOf || db.list('entry', c.user.org).some((x) => x.reversalOf === e.id)) bad('This entry cannot be reversed again', 409);
    db.put('entry', { org: c.user.org, date: e.date, memo: `Reversal: ${e.memo}`, reversalOf: e.id, lines: e.lines.map((l: any) => ({ account: l.account, debit: l.credit, credit: l.debit })) });
    audit(db, c.user, 'ledger.reversed', e.id);
    return ledger(c);
  });

  r.get('/dpr/:pid', (c, req) => { allow(c.user, ...STAFF); return byProject(c, 'dpr', req.params.pid).sort((a, b) => b.date.localeCompare(a.date)); });
  r.post('/dpr/:pid', (c, req) => {
    allow(c.user, 'owner', 'manager', 'engineer', 'supervisor');
    own(c, 'project', req.params.pid);
    return db.put('dpr', { org: c.user.org, projectId: req.params.pid, date: date(req.body.date), note: str(req.body.note, 'Report', 3000), by: c.user.name } as Partial<Doc> & { org: string });
  });
}
