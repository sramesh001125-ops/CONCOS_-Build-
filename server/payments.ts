// Wage settlement records: payment preferences, instructions, batches, references and the worker's acknowledgement.
// No provider is connected. Nothing here moves or confirms money.
import crypto from 'node:crypto';
import type { Router } from 'express';
import type { Db, Doc } from './db.ts';
import { route, own, allow, audit, bad, str, num, type Ctx } from './core.ts';
import { wagesSummary } from './construction.ts';
import { notify } from './notices.ts';
import { r2 } from '../shared/rules.ts';
import { METHODS, PAY_NOTICE, mask, maskUpi, upiLink } from '../shared/payments.ts';

// Account details are encrypted when DATA_KEY is set. Without it they are stored as typed, and the app says so.
const key = () => (process.env.DATA_KEY ? crypto.createHash('sha256').update(process.env.DATA_KEY).digest() : null);
const seal = (v: string) => {
  const k = key(); if (!k || !v) return v;
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv), body = Buffer.concat([c.update(v, 'utf8'), c.final()]);
  return `enc:${Buffer.concat([iv, c.getAuthTag(), body]).toString('base64')}`;
};
const open = (v: string) => {
  if (!v?.startsWith('enc:')) return v ?? '';
  const k = key(); if (!k) return '';
  const raw = Buffer.from(v.slice(4), 'base64'), d = crypto.createDecipheriv('aes-256-gcm', k, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
};

export const prefsOf = (db: Db, userId: string) => {
  const p = db.get('payprefs', userId);
  return p ? { method: p.method as string, upiId: open(p.upiId), holder: open(p.holder), bank: p.bank as string, account: open(p.account), ifsc: p.ifsc as string } : null;
};
const masked = (db: Db, userId: string) => {
  const p = prefsOf(db, userId);
  return { notice: PAY_NOTICE, encrypted: !!key(), verified: false, set: !!p, method: p?.method ?? '', upiId: p ? maskUpi(p.upiId) : '', holder: p?.holder ?? '', bank: p?.bank ?? '', account: p ? mask(p.account) : '', ifsc: p?.ifsc ?? '' };
};

/** Checks a payment method and reference, and refuses a reference already used by this organisation. */
export function settlement(db: Db, org: string, b: any) {
  const method = b.method ? (METHODS.includes(b.method) ? b.method as string : bad('Choose how it was paid')) : 'not stated';
  const reference = String(b.reference ?? '').trim().slice(0, 60);
  const note = String(b.note ?? '').trim().slice(0, 300);
  if ((method === 'upi' || method === 'bank') && !reference) bad('Enter the transaction reference from your UPI or bank app');
  if ((method === 'cash' || method === 'other') && !note) bad('Say why this was not paid by UPI or bank transfer');
  if (reference) {
    const used = (x: Doc) => x.reference?.toLowerCase() === reference.toLowerCase();
    if (db.list('payment', org).some((x) => used(x) && x.status !== 'failed') || db.list('booking', org).some((x) => x.payment && used(x.payment as Doc)))
      bad('This transaction reference is already recorded', 409);
  }
  return { method, reference, note };
}

const PAYERS = ['owner', 'accountant'] as const;
const dueOf = (c: Ctx, workerId: string) => wagesSummary(c).find((x) => x.workerId === workerId)?.due ?? 0;

export function recordPayment(c: Ctx, id: string, b: any, extra: object = {}) {
  const w = own(c, 'worker', b.workerId), amount = r2(num(b.amount, 'Amount', 0.01));
  const due = dueOf(c, w.id);
  if (amount > due) bad(`Amount is more than wages due (Rs ${due})`);
  const p = c.db.put('payment', { id, org: c.user.org, workerId: w.id, amount, at: new Date().toISOString(), ...settlement(c.db, c.user.org, b), status: 'recorded', recordedBy: c.user.name, ...extra });
  audit(c.db, c.user, 'wage.paid.recorded', p.id, null, p);
  if (w.linkedUser) notify(c.db, w.linkedUser, `Wage payment of Rs ${amount} recorded by the employer. Confirm when you receive it.`, 'payments');
  return p;
}

export function paymentRoutes(db: Db, router: Router) {
  const r = route(db, router);

  // ---- the worker's or mastri's own payment preference ----
  const person = (c: Ctx) => { if (!c.user.profile) bad('Only workers and mastris keep payment details here', 403); };
  r.get('/pay/prefs', (c) => { person(c); return masked(db, c.user.id); });
  r.post('/pay/prefs', (c, req) => {
    person(c);
    const b = req.body, method = ['upi', 'bank', 'assisted'].includes(b.method) ? b.method : bad('Choose UPI, bank transfer or assisted');
    let upiId = '', holder = '', bank = '', account = '', ifsc = '';
    if (method === 'upi') { upiId = str(b.upiId, 'UPI ID', 80); if (!/^[\w.\-]{2,}@[A-Za-z][\w]{1,}$/.test(upiId)) bad('A UPI ID looks like name@bank'); }
    if (method === 'bank') {
      holder = str(b.holder, 'Account holder name', 80); bank = str(b.bank, 'Bank name', 80);
      account = str(b.account, 'Account number', 24).replace(/\s/g, ''); if (!/^\d{6,20}$/.test(account)) bad('Account number must have 6 to 20 digits');
      ifsc = str(b.ifsc, 'IFSC', 11).toUpperCase(); if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) bad('IFSC has 11 characters, like ABCD0123456');
    }
    // A PIN or password for banking is never asked for and has no place to be stored.
    db.put('payprefs', { id: c.user.id, org: '-', method, upiId: seal(upiId), holder: seal(holder), bank, account: seal(account), ifsc });
    audit(db, c.user, 'payment.preference.changed', c.user.id, null, { method });
    return masked(db, c.user.id);
  });

  // ---- instructions: shown only to someone who actually owes this person money ----
  r.post('/pay/instruct', (c, req) => {
    let userId = '', name = '', amount = 0, note = '';
    if (req.body.bookingId) {
      const b = db.get('booking', String(req.body.bookingId));
      const job = b && db.get('job', b.jobId);
      if (!b || !job || job.org !== c.user.org || !['owner', 'accountant', 'manager', 'hirer', 'mastri'].includes(c.user.role)) bad('Booking not found', 404);
      if (b!.state !== 'completed') bad('Payment instructions are available after the work is completed', 409);
      userId = b!.workerId; name = db.get('user', userId)!.name; note = job!.title;
      amount = r2(num(req.body.amount ?? ((b!.terms ?? job).rate * b!.days), 'Amount', 0.01));
    } else {
      allow(c.user, ...PAYERS);
      const w = own(c, 'worker', req.body.workerId);
      const due = dueOf(c, w.id);
      if (due <= 0) bad('Nothing is due to this worker', 409);
      amount = r2(num(req.body.amount ?? due, 'Amount', 0.01));
      if (amount > due) bad(`Amount is more than wages due (Rs ${due})`);
      userId = (w.linkedUser as string) ?? ''; name = w.name; note = `Wages ${w.name}`;
    }
    const p = userId ? prefsOf(db, userId) : null;
    audit(db, c.user, 'payment.instruction.prepared', userId || String(req.body.workerId ?? req.body.bookingId), null, { amount, method: p?.method ?? 'none' });
    return {
      beneficiary: name, amount, method: p?.method ?? '', status: 'Instruction only. Nothing has been paid.', notice: PAY_NOTICE,
      upiId: p?.method === 'upi' ? p.upiId : '', upiLink: p?.method === 'upi' && p.upiId ? upiLink(p.upiId, name, amount, note) : '',
      bank: p?.method === 'bank' ? { holder: p.holder, bank: p.bank, account: p.account, ifsc: p.ifsc } : null,
      message: !p ? 'This worker has not saved payment details in their own account. Ask them directly.' : p.method === 'assisted' ? 'This worker asked for assisted payment.' : '',
    };
  });

  // ---- records ----
  const records = (c: Ctx) => {
    const names = new Map(db.list('worker', c.user.org).map((w) => [w.id, w.name]));
    return db.list('payment', c.user.org).map((p) => ({ id: p.id, worker: names.get(p.workerId) ?? 'worker', amount: p.amount, at: p.at, method: p.method ?? 'not stated', reference: p.reference ?? '', note: p.note ?? '', status: p.status ?? 'recorded', reply: p.reply ?? '' }))
      .sort((a, b) => b.at.localeCompare(a.at));
  };
  r.get('/pay/records', (c) => { allow(c.user, 'owner', 'accountant', 'manager', 'auditor'); return records(c); });
  // A failed transfer reopens the wage liability. The original record stays.
  r.post('/pay/failed', (c, req) => {
    allow(c.user, ...PAYERS);
    const p = own(c, 'payment', req.body.id);
    if (p.status === 'failed') bad('Already marked as failed', 409);
    db.put('payment', { ...p, status: 'failed', failedAt: new Date().toISOString(), failedWhy: str(req.body.note, 'Reason', 300) });
    audit(db, c.user, 'wage.payment.failed', p.id, { status: p.status }, { status: 'failed' });
    return records(c);
  });

  // ---- the worker's side ----
  const mine = (c: Ctx) => db.list('worker').filter((w) => w.linkedUser === c.user.id)
    .flatMap((w) => db.list('payment', w.org).filter((p) => p.workerId === w.id).map((p) => ({ id: p.id, employer: db.get('org', w.org)?.name ?? '', amount: p.amount, at: p.at, method: p.method ?? 'not stated', reference: p.reference ?? '', status: p.status ?? 'recorded', reply: p.reply ?? '' })))
    .sort((a, b) => b.at.localeCompare(a.at));
  r.get('/pay/mine', (c) => { person(c); return mine(c); });
  r.post('/pay/ack', (c, req) => {
    person(c);
    const p = db.get('payment', str(req.body.paymentId, 'Payment', 120));
    const w = p && db.get('worker', p.workerId);
    if (!p || !w || w.linkedUser !== c.user.id) bad('Payment not found', 404);
    if (!['recorded', 'disputed', undefined].includes(p!.status)) bad('This payment is already closed', 409);
    const received = req.body.received === true;
    const reply = received ? String(req.body.note ?? '').slice(0, 300) : str(req.body.note, 'What is wrong', 300);
    db.put('payment', { ...p!, status: received ? 'acknowledged' : 'disputed', reply, repliedAt: new Date().toISOString() });
    audit(db, { id: c.user.id, org: p!.org, name: c.user.name }, `wage.payment.${received ? 'acknowledged' : 'disputed'}`, p!.id);
    db.list('user', p!.org).filter((u) => ['owner', 'accountant'].includes(u.role)).forEach((u) => notify(db, u.id, `${w!.name} ${received ? 'acknowledged' : 'disputed'} a wage payment of Rs ${p!.amount}.`, 'payments'));
    return mine(c);
  });

  // ---- weekly or monthly batches: prepare, approve, then record each transfer ----
  const batchView = (c: Ctx) => db.list('paybatch', c.user.org).sort((a, b) => b.at.localeCompare(a.at)).map((x) => ({
    ...x, total: r2(x.items.reduce((s: number, i: any) => s + i.amount, 0)), recorded: r2(x.items.filter((i: any) => i.state === 'recorded').reduce((s: number, i: any) => s + i.amount, 0)) }));
  r.get('/pay/batches', (c) => { allow(c.user, 'owner', 'accountant', 'manager', 'auditor'); return batchView(c); });
  r.post('/pay/batch', (c, req) => {
    allow(c.user, ...PAYERS);
    const id = `${c.user.org}_b_${str(req.body.requestId, 'Request id', 60)}`;
    if (db.get('paybatch', id)) return batchView(c);
    // A worker already waiting in another open batch is left out, so nobody is paid twice.
    const waiting = new Set(db.list('paybatch', c.user.org).flatMap((x) => x.items.filter((i: any) => i.state === 'pending').map((i: any) => i.workerId)));
    const wanted: string[] | null = Array.isArray(req.body.workerIds) ? req.body.workerIds : null;
    const items = wagesSummary(c).filter((w) => w.due > 0 && !waiting.has(w.workerId) && (!wanted || wanted.includes(w.workerId))).map((w) => ({ workerId: w.workerId, name: w.name, amount: w.due, state: 'pending' }));
    if (!items.length) bad('No unpaid approved wages to put in a batch', 409);
    db.put('paybatch', { id, org: c.user.org, items, status: 'prepared', maker: c.user.id, makerName: c.user.name, at: new Date().toISOString() });
    audit(db, c.user, 'wage.batch.prepared', id, null, { workers: items.length });
    return batchView(c);
  });
  r.post('/pay/batch/approve', (c, req) => {
    allow(c.user, 'owner', 'manager');
    const x = own(c, 'paybatch', req.body.id);
    if (x.status !== 'prepared') bad('This batch is already approved', 409);
    const others = db.list('user', c.user.org).some((u) => ['owner', 'manager'].includes(u.role) && u.id !== x.maker);
    if (x.maker === c.user.id && others) bad('Another owner or manager has to approve a batch you prepared', 403);
    db.put('paybatch', { ...x, status: 'approved', approvedBy: c.user.name, selfApproved: x.maker === c.user.id, approvedAt: new Date().toISOString() });
    audit(db, c.user, 'wage.batch.approved', x.id);
    return batchView(c);
  });
  r.post('/pay/batch/record', (c, req) => {
    allow(c.user, ...PAYERS);
    const x = own(c, 'paybatch', req.body.id);
    if (x.status !== 'approved') bad('Approve the batch first', 409);
    const item = x.items.find((i: any) => i.workerId === req.body.workerId) ?? bad('Worker is not in this batch', 404);
    if (item.state === 'recorded') bad('This payment is already recorded', 409);
    let patch: object;
    if (req.body.failed === true) patch = { state: 'failed', why: str(req.body.note, 'Reason', 300) };
    else {
      const p = recordPayment(c, `${x.id}_${item.workerId}`, { ...req.body, workerId: item.workerId, amount: req.body.amount ?? item.amount }, { batchId: x.id });
      patch = { state: 'recorded', paid: p.amount, reference: p.reference };
    }
    db.put('paybatch', { ...x, items: x.items.map((i: any) => (i.workerId === item.workerId ? { ...i, ...patch } : i)) });
    return batchView(c);
  });
  // The sheet a payer takes to their bank. Contains account details, so only payers get it, and it is audited.
  r.get('/pay/batch/:id/sheet', (c, req) => {
    allow(c.user, ...PAYERS);
    const x = own(c, 'paybatch', req.params.id);
    if (x.status !== 'approved') bad('Approve the batch first', 409);
    const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const lines = [['Worker', 'Amount', 'Method', 'UPI ID', 'Account holder', 'Account number', 'IFSC', 'Status'], ...x.items.map((i: any) => {
      const u = db.get('worker', i.workerId)?.linkedUser, p = u ? prefsOf(db, u) : null;
      return [i.name, i.amount, p?.method ?? '', p?.upiId ?? '', p?.holder ?? '', p?.account ?? '', p?.ifsc ?? '', i.state];
    })];
    audit(db, c.user, 'wage.batch.exported', x.id);
    return { csv: lines.map((l) => l.map(cell).join(',')).join('\n') };
  });
}
