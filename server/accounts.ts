// Books built from the records the other modules already hold, plus the vouchers an accountant types.
// Nothing is copied: wages, bills, orders and work orders are turned into entries each time the books are read.
import type { Router } from 'express';
import { measurementBook } from './measure.ts';
import type { Db, Doc } from './db.ts';
import { route, own, allow, audit, bad, str, num, date, type Ctx } from './core.ts';
import { rows, cashFlow } from './registers.ts';
import { wagesSummary } from './construction.ts';
import { todayIST } from './stores.ts';
import { ACCOUNTS, MONEY_ACCOUNTS, statements, balances, byParty, cashStatement, ageing, dr, cr, type Account, type AccountType, type Posting } from '../shared/accounts.ts';
import { checkEntry, boqTotal, r2 } from '../shared/rules.ts';

const READ = ['owner', 'manager', 'accountant', 'auditor'] as const;
const WRITE = ['owner', 'accountant'] as const;
const day = (iso: unknown) => String(iso ?? '').slice(0, 10);

export const accountsOf = (c: Ctx): Account[] => [...ACCOUNTS, ...c.db.list('account', c.user.org).map((a) => ({ name: a.name as string, type: a.type as AccountType, custom: true }))];

export function journal(c: Ctx): Posting[] {
  const org = c.user.org, out: Posting[] = [];
  const projects = new Map(c.db.list('project', org).map((p) => [p.id, p]));
  const post = (p: Posting) => { const lines = p.lines.filter((l) => l.debit || l.credit); if (lines.length) out.push({ ...p, lines }); };

  for (const e of c.db.list('entry', org)) post({ date: e.date, memo: e.memo, source: e.source ?? 'Journal', ref: e.id, projectId: e.projectId ?? null, party: e.party, lines: e.lines });

  const workers = new Map(c.db.list('worker', org).map((w) => [w.id, w.name as string]));
  for (const a of c.db.list('attendance', org).filter((a) => a.approved))
    post({ date: a.date, memo: `Wages: ${workers.get(a.workerId) ?? 'worker'}`, source: 'Attendance', ref: a.id, projectId: a.projectId, party: workers.get(a.workerId), lines: [dr('Labour wages', a.wage), cr('Wages payable', a.wage)] });
  // Settling a wage never records the expense again: it only clears what was owed.
  const from = (m: unknown) => (m === 'upi' || m === 'bank' ? 'Bank' : 'Cash');
  for (const p of c.db.list('payment', org)) {
    const name = workers.get(p.workerId) ?? 'worker', base = { source: 'Wage payment', ref: p.id, projectId: null, party: workers.get(p.workerId) };
    post({ ...base, date: day(p.at), memo: `Wages paid: ${name}${p.reference ? ` (ref ${p.reference})` : ''}`, lines: [dr('Wages payable', p.amount), cr(from(p.method), p.amount)] });
    // A failed transfer is reversed, never deleted.
    if (p.status === 'failed') post({ ...base, date: day(p.failedAt), memo: `Reversal, payment failed: ${name}`, lines: [dr(from(p.method), p.amount), cr('Wages payable', p.amount)] });
  }

  // A running bill counts only after a person has certified it.
  for (const b of c.db.list('bill', org).filter((b) => b.status === 'certified'))
    post({ date: day(b.certifiedAt), memo: `Running bill ${b.number}`, source: 'RA bill', ref: b.id, projectId: b.projectId, party: projects.get(b.projectId)?.client,
      lines: [dr('Receivables', b.net), dr('Retention receivable', b.retention), dr('Advances from clients', b.advanceRecovery), cr('Contract income', b.current)] });

  for (const o of rows(c, 'po').filter((o) => o.status === 'delivered'))
    post({ date: day(o.deliveredAt ?? o.at), memo: `Material delivered: ${o.enquiry}`, source: 'Purchase order', ref: o.id, projectId: o.projectId, party: o.vendor, lines: [dr('Materials', o.amount), cr('Payables', o.amount)] });

  for (const s of rows(c, 'subcontract').filter((s) => s.status !== 'draft' && Number(s.billed) > 0)) {
    const billed = Number(s.billed), held = r2((billed * Number(s.retentionPct || 0)) / 100);
    post({ date: day(s.at), memo: `Work order billed: ${s.scope}`, source: 'Work order', ref: s.id, projectId: s.projectId, party: s.vendor, lines: [dr('Subcontractor charges', billed), cr('Payables', billed - held), cr('Retention payable', held)] });
  }

  // Workers hired through the exchange for work outside a project. Project work is counted through attendance.
  for (const b of c.db.list('booking', org).filter((b) => b.payment)) {
    const job = c.db.get('job', b.jobId);
    if (!job || job.projectId) continue;
    post({ date: day(b.payment.at), memo: `Hired work: ${job.title}`, source: 'Labour booking', ref: b.id, projectId: null, party: c.db.get('user', b.workerId)?.name, lines: [dr('Labour wages', b.payment.amount), cr(from(b.payment.method), b.payment.amount)] });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** Contract, budget, actual and committed cost kept apart. Margin is shown only when there is enough to work it out. */
export function positionOf(c: Ctx, p: Doc, all: Posting[]) {
  const org = c.user.org, of = (key: string) => rows(c, key, p.id);
  const changes = r2(of('change').filter((x) => x.status === 'approved').reduce((s, x) => s + x.amount, 0));
  const budgets = c.db.list('budget', org).filter((b) => b.projectId === p.id);
  const budget = budgets.length ? r2(budgets.reduce((s, b) => s + b.amount, 0)) : null;
  const actual = statements(all.filter((e) => e.projectId === p.id), accountsOf(c)).profitLoss.totalExpense;
  const committed = r2(of('po').filter((x) => x.status === 'issued').reduce((s, x) => s + x.amount, 0)
    + of('subcontract').filter((x) => x.status === 'approved').reduce((s, x) => s + Math.max(0, x.value - Number(x.billed || 0)), 0));
  const items = c.db.list('boq', org).filter((b) => b.projectId === p.id);
  const missing: string[] = [];
  if (!items.length) missing.push('No BOQ');
  else if (items.some((b) => !b.rate || !b.qty)) missing.push('Some BOQ items have no quantity or rate');
  const empty = (p.sections ?? []).filter((s: string) => !items.some((b) => b.section === s));
  if (items.length && empty.length) missing.push(`BOQ sections not estimated: ${empty.join(', ')}`);
  if (budget === null) missing.push('No approved cost budget');
  // Estimate to complete is what is left of the budget after money spent and committed. Never below zero.
  const toComplete = budget === null ? null : r2(Math.max(0, budget - actual - committed));
  const forecast = budget === null ? null : r2(actual + committed + (toComplete ?? 0));
  return { id: p.id, name: p.name, contract: r2(p.value + changes), boq: boqTotal(items as any), budget, actual, committed, toComplete,
    budgetVariance: budget === null ? null : r2(budget - actual - committed),
    expectedMargin: budget === null || missing.length ? null : r2(p.value + changes - forecast!), missing };
}

export function books(c: Ctx, projectId = '') {
  if (projectId) own(c, 'project', projectId);
  const all = journal(c), accounts = accountsOf(c);
  const scope = projectId ? all.filter((p) => p.projectId === projectId) : all;
  const projects = c.db.list('project', c.user.org);
  const profit = (list: Posting[]) => statements(list, accounts).profitLoss;
  const profitability = projects.map((p) => {
    const x = profit(all.filter((e) => e.projectId === p.id));
    return { id: p.id, name: p.name, income: x.totalIncome, expense: x.totalExpense, profit: x.profit, marginPct: x.totalIncome ? r2((x.profit / x.totalIncome) * 100) : null };
  });
  const actual = balances(scope);
  const budgets = c.db.list('budget', c.user.org).filter((b) => !projectId || b.projectId === projectId);
  const budget = accounts.filter((a) => a.type === 'expense').map((a) => {
    const planned = r2(budgets.filter((b) => b.category === a.name).reduce((s, b) => s + b.amount, 0)), spent = actual[a.name] ?? 0;
    return { category: a.name, budget: planned, actual: spent, left: r2(planned - spent) };
  }).filter((x) => x.budget || x.actual);
  const cashBook = scope.flatMap((p) => p.lines.filter((l) => MONEY_ACCOUNTS.includes(l.account)).map((l) => ({ date: p.date, memo: p.memo, received: l.debit, paid: l.credit })));
  const unclassified = statements(all, accounts).trial.rows.filter((r) => r.type === 'unclassified').map((r) => r.account);
  const waiting = c.db.list('bill', c.user.org).filter((b) => b.status !== 'certified');
  const checks = [
    { check: 'Every entry has equal debits and credits', ok: all.every((p) => checkEntry(p.lines).ok) },
    { check: 'Every account is classified', ok: !unclassified.length, note: unclassified.join(', ') },
    { check: 'Cash balance is not negative', ok: (balances(all).Cash ?? 0) >= 0, note: 'Record opening cash as money received into Owner capital' },
    { check: 'Bank balance is not negative', ok: (balances(all).Bank ?? 0) >= 0, note: 'Record the opening bank balance as money received into Owner capital' },
    { check: 'No wage payment is disputed', ok: !c.db.list('payment', c.user.org).some((p) => p.status === 'disputed'), note: 'See Wage payments' },
    { check: 'No running bill is waiting to be certified', ok: !waiting.length, note: waiting.length ? `${waiting.length} bill(s) waiting` : '' },
  ].map((x) => ({ ...x, note: x.ok ? '' : x.note ?? '' }));
  const st = statements(scope, accounts);
  return {
    ...st, accounts, cashStatement: cashStatement(scope),
    ageing: { receivables: ageing(scope, ['Receivables', 'Retention receivable'], 1, todayIST()), payables: ageing(scope, ['Payables', 'Retention payable', 'Wages payable'], -1, todayIST()) },
    position: projects.filter((p) => !projectId || p.id === projectId).map((p) => positionOf(c, p, all)),
    lockedUpto: c.db.get('period', c.user.org)?.upto ?? '', projects: projects.map((p) => ({ id: p.id, name: p.name })), profitability, company: profit(all),
    receivables: byParty(scope, ['Receivables', 'Retention receivable'], 1),
    payables: byParty(scope, ['Payables', 'Retention payable', 'Wages payable'], -1),
    wagesDue: r2(wagesSummary(c).reduce((s, w) => s + Math.max(0, w.due), 0)),
    budget, boq: projectId ? boqTotal(c.db.list('boq', c.user.org).filter((b) => b.projectId === projectId) as any) : null,
    cash: { received: r2(cashBook.reduce((s, x) => s + x.received, 0)), paid: r2(cashBook.reduce((s, x) => s + x.paid, 0)), rows: cashBook.slice(0, 50) },
    forecast: projectId ? cashFlow(c, projectId).windows : null,
    tax: scope.flatMap((p) => p.lines.filter((l) => /GST|TDS/.test(l.account)).map((l) => ({ date: p.date, memo: p.memo, party: p.party ?? '', account: l.account, amount: r2(l.debit || l.credit) }))),
    checks, journal: scope.slice(0, 60).map((p) => ({ date: p.date, memo: p.memo, source: p.source, amount: r2(p.lines.reduce((s, l) => s + l.debit, 0)) })),
  };
}

/** What a voucher may be booked to. */
export const VOUCHERS = {
  expense: (a: Account) => a.type === 'expense' || a.name === 'Materials in stock',
  income: (a: Account) => a.type === 'income',
  receipt: (a: Account) => ['Receivables', 'Retention receivable', 'TDS receivable', 'Advances from clients', 'Owner capital'].includes(a.name),
  payment: (a: Account) => ['Payables', 'Retention payable', 'TDS payable', 'Output GST', 'Owner capital'].includes(a.name),
};

export function accountRoutes(db: Db, router: Router) {
  const r = route(db, router);
  r.get('/accounts', (c, req) => { allow(c.user, ...READ); return books(c, String(req.query.projectId ?? '')); });

  r.post('/accounts/category', (c, req) => {
    allow(c.user, ...WRITE);
    const name = str(req.body.name, 'Category name', 60);
    const type = (['income', 'expense', 'asset', 'liability', 'equity'].includes(req.body.type) ? req.body.type : bad('Choose the type of category')) as AccountType;
    if (accountsOf(c).some((a) => a.name.toLowerCase() === name.toLowerCase())) bad('This category already exists', 409);
    db.put('account', { org: c.user.org, name, type });
    audit(db, c.user, 'account.category.added', name, null, { type });
    return books(c);
  });

  // One simple form for the person; two or more balanced lines in the books.
  // Entries dated on or before the lock date can no longer be added.
  r.post('/accounts/lock', (c, req) => {
    allow(c.user, 'owner');
    const upto = req.body.upto ? date(req.body.upto, 'Lock date') : '';
    db.put('period', { id: c.user.org, org: c.user.org, upto });
    audit(db, c.user, 'accounts.period.locked', upto || 'unlocked');
    return books(c);
  });

  r.post('/accounts/voucher', (c, req) => {
    allow(c.user, ...WRITE);
    const b = req.body, id = `${c.user.org}_v_${str(b.requestId, 'Request id', 60)}`;
    if (db.get('entry', id)) return books(c);
    const kind = (Object.hasOwn(VOUCHERS, b.kind) ? b.kind : bad('Choose the type of entry')) as keyof typeof VOUCHERS;
    const account = accountsOf(c).find((a) => a.name === b.category && VOUCHERS[kind](a)) ?? bad('Choose a category that fits this entry');
    const name = (account as Account).name;
    const base = r2(num(b.amount, 'Amount', 0.01));
    const lockedUpto = db.get('period', c.user.org)?.upto ?? '';
    if (lockedUpto && date(b.date, 'Date') <= lockedUpto) bad(`Books are locked up to ${lockedUpto}`, 409);
    const money = b.via === 'bank' ? 'Bank' : 'Cash';
    const taxed = kind === 'expense' || kind === 'income';
    const gst = taxed ? r2((base * num(b.gstPct || 0, 'GST %', 0, 100)) / 100) : 0;
    const tds = taxed ? r2((base * num(b.tdsPct || 0, 'TDS %', 0, 100)) / 100) : 0;
    const settled = r2(base + gst - tds), credit = b.paid === 'later';
    const lines = kind === 'expense' ? [dr(name, base), dr('Input GST', gst), cr(credit ? 'Payables' : money, settled), cr('TDS payable', tds)]
      : kind === 'income' ? [dr(credit ? 'Receivables' : money, settled), dr('TDS receivable', tds), cr(name, base), cr('Output GST', gst)]
      : kind === 'receipt' ? [dr(money, base), cr(name, base)] : [dr(name, base), cr(money, base)];
    const projectId = b.projectId ? own(c, 'project', b.projectId).id : null;
    const party = String(b.party ?? '').trim().slice(0, 100);
    const entry = db.put('entry', { id, org: c.user.org, date: date(b.date, 'Date'), memo: String(b.memo ?? '').trim().slice(0, 200) || `${name}${party ? `: ${party}` : ''}`,
      lines: lines.filter((l) => l.debit || l.credit), reversalOf: null, projectId, party, source: 'Voucher' });
    audit(db, c.user, 'ledger.voucher', entry.id, null, entry);
    return books(c);
  });

  r.post('/accounts/budget', (c, req) => {
    allow(c.user, 'owner', 'manager', 'accountant');
    const p = own(c, 'project', req.body.projectId);
    const category = accountsOf(c).find((a) => a.type === 'expense' && a.name === req.body.category)?.name ?? bad('Choose an expense category');
    const id = `${p.id}_${category}`, before = db.get('budget', id);
    db.put('budget', { id, org: c.user.org, projectId: p.id, category, amount: r2(num(req.body.amount, 'Budget amount')) });
    audit(db, c.user, 'budget.set', id, before ?? null, { amount: Number(req.body.amount) });
    return books(c, p.id);
  });

  r.post('/bill-certify', (c, req) => {
    allow(c.user, 'owner', 'manager');
    const bill = own(c, 'bill', req.body.id) as Doc;
    if (bill.status === 'certified') bad('This bill is already certified', 409);
    // Progress estimates are not enough: certified work must be covered by approved measurements.
    const measured = measurementBook(c, bill.projectId).measuredValue;
    if (bill.workToDate > measured + 0.5) bad(`Approved measurements cover only Rs ${measured}. Record and approve measurements before certifying Rs ${bill.workToDate}.`, 409);
    db.put('bill', { ...bill, status: 'certified', certifiedBy: c.user.name, certifiedAt: new Date().toISOString() });
    audit(db, c.user, 'bill.certified', bill.id, { status: bill.status }, { status: 'certified' });
    return { ok: true };
  });
}
