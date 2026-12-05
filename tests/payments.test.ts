// Wage settlement, accounting entries and their safeguards, with invented people.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.ts';
import { createApp } from '../server/app.ts';

let server: any, db: any, base = '';
before(async () => { db = await openDb(null); server = createApp(db).listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}/api`; });
after(() => server.close());
async function call(p: string, body?: unknown, token?: string) {
  const res = await fetch(base + p, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: (await res.json()) as any };
}
const ok = async (p: string, b?: unknown, t?: string) => { const r = await call(p, b, t); assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.data)}`); return r.data; };
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const pin = '123456';

test('wage: approval, instruction, record, acknowledgement, failure and the books', async () => {
  const owner = (await ok('/auth/register-org', { orgName: 'Pay Co', name: 'Owner', phone: '9700000001', pin })).token;
  const me = await ok('/auth/register-public', { role: 'worker', name: 'Ravi', phone: '9700000002', pin, skills: ['Mason'], area: 'Miyapur', rate: 800, adult: true, consent: true });
  const other = await ok('/auth/register-public', { role: 'worker', name: 'Other', phone: '9700000003', pin, skills: ['Mason'], area: 'Miyapur', rate: 800, adult: true, consent: true });
  const project = await ok('/projects', { name: 'P', client: 'C', site: 'Miyapur', start: today, end: today, value: 100000, template: 'Residential' }, owner);
  const w = await ok('/workers', { name: 'Ravi', phone: '9700000002', skill: 'Mason', rate: 800 }, owner);
  db.put('worker', { ...db.get('worker', w.id), linkedUser: me.user.id });
  const att = await ok('/attendance', { projectId: project.id, workerId: w.id, date: today, status: 'present' }, owner);
  await ok('/attendance/approve', { items: [{ id: att.id, version: att.version }] }, owner);

  // Preferences: validated, masked for display, never a PIN field.
  assert.equal((await call('/pay/prefs', { method: 'upi', upiId: 'nonsense' }, me.token)).status, 400);
  const prefs = await ok('/pay/prefs', { method: 'bank', holder: 'Ravi K', bank: 'Demo Bank', account: '123456789012', ifsc: 'DEMO0123456' }, me.token);
  assert.ok(!JSON.stringify(prefs).includes('123456789012'), 'account number is masked');
  assert.equal((await call('/pay/prefs', undefined, owner)).status, 403);

  const ins = await ok('/pay/instruct', { workerId: w.id }, owner);
  assert.equal(ins.amount, 800); assert.equal(ins.bank.account, '123456789012'); assert.match(ins.status, /Nothing has been paid/);
  assert.equal((await ok('/wages', undefined, owner))[0].due, 800, 'an instruction is not a payment');
  const stranger = (await ok('/auth/register-org', { orgName: 'Other Co', name: 'O', phone: '9700000004', pin })).token;
  assert.equal((await call('/pay/instruct', { workerId: w.id }, stranger)).status, 404);

  assert.equal((await call('/payments', { workerId: w.id, amount: 800, method: 'upi', requestId: 'a' }, owner)).status, 400, 'a UPI payment needs a reference');
  assert.equal((await call('/payments', { workerId: w.id, amount: 800, method: 'cash', requestId: 'b' }, owner)).status, 400, 'cash needs a reason');
  const paid = await ok('/payments', { workerId: w.id, amount: 400, method: 'bank', reference: 'UTR1', requestId: 'c' }, owner);
  assert.equal(paid.status, 'recorded');
  assert.equal((await call('/payments', { workerId: w.id, amount: 400, method: 'bank', reference: 'utr1', requestId: 'd' }, owner)).status, 409, 'same reference twice');

  assert.equal((await call('/pay/ack', { paymentId: paid.id, received: true }, other.token)).status, 404);
  assert.equal((await ok('/pay/ack', { paymentId: paid.id, received: true }, me.token))[0].status, 'acknowledged');

  // Batch for the rest: prepared, approved, recorded once.
  const batch = (await ok('/pay/batch', { requestId: 'wk1' }, owner))[0];
  assert.equal(batch.total, 400);
  assert.equal((await call('/pay/batch', { requestId: 'wk2' }, owner)).status, 409, 'already waiting in a batch');
  assert.equal((await call('/pay/batch/record', { id: batch.id, workerId: w.id, method: 'bank', reference: 'UTR2' }, owner)).status, 409, 'not approved yet');
  await ok('/pay/batch/approve', { id: batch.id }, owner);
  assert.match((await ok(`/pay/batch/${batch.id}/sheet`, undefined, owner)).csv, /123456789012/);
  await ok('/pay/batch/record', { id: batch.id, workerId: w.id, method: 'bank', reference: 'UTR2' }, owner);
  assert.equal((await call('/pay/batch/record', { id: batch.id, workerId: w.id, method: 'bank', reference: 'UTR3' }, owner)).status, 409);
  assert.equal((await ok('/wages', undefined, owner))[0].due, 0);

  // Books: one expense of 800, liability cleared from the bank, statements balance.
  let books = await ok('/accounts', undefined, owner);
  assert.equal(books.profitLoss.totalExpense, 800, 'settlement does not record the expense again');
  assert.equal(books.trial.debit, books.trial.credit);
  assert.equal(books.balanceSheet.totalAssets, books.balanceSheet.totalLiabilitiesAndEquity);
  assert.equal(books.cashStatement.operating, -800);
  const second = (await ok('/pay/records', undefined, owner)).find((p: any) => p.reference === 'UTR2');
  await ok('/pay/failed', { id: second.id, note: 'Bank returned it' }, owner);
  assert.equal((await ok('/wages', undefined, owner))[0].due, 400, 'a failed transfer is due again');
  books = await ok('/accounts', undefined, owner);
  assert.equal(books.cashStatement.operating, -400);
  assert.equal(books.trial.debit, books.trial.credit);
  assert.equal(books.ageing.payables[0].total, 400);

  // Position: no budget means no variance and no margin.
  assert.equal(books.position[0].budgetVariance, null);
  assert.equal(books.position[0].expectedMargin, null);
  assert.ok(books.position[0].missing.length);
  assert.equal((await ok('/dashboard', undefined, owner)).kpi.budgetVariance, null);

  // A locked period refuses new vouchers.
  await ok('/accounts/lock', { upto: today }, owner);
  assert.equal((await call('/accounts/voucher', { kind: 'expense', category: 'Fuel', amount: 10, date: today, requestId: 'v1' }, owner)).status, 409);
});
