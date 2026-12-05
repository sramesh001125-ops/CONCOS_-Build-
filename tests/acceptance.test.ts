import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.ts';
import { createApp } from '../server/app.ts';
import { GROUPS, MODULES, AGENTS } from '../shared/catalog.ts';
import fs from 'node:fs';
import express from 'express';
import { VERSION } from '../shared/changelog.ts';
import { mountSample } from '../server/sample.ts';
import { wageFor, orderQty, levelBids, raBill, checkMilestones, checkEntry } from '../shared/rules.ts';

let base = '', server: any;
before(async () => { server = createApp(await openDb(null)).listen(0); base = `http://127.0.0.1:${server.address().port}/api`; });
after(() => server.close());
async function call(path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: (await res.json()) as any };
}
const ok = async (p: string, b?: unknown, t?: string) => { const r = await call(p, b, t); assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.data)}`); return r.data; };
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

test('every module and agent is in exactly one group', () => {
  const ids = (k: 'modules' | 'agents') => GROUPS.flatMap((g) => g[k]).sort((a, b) => a - b);
  assert.deepEqual(ids('modules'), MODULES.map((m) => m.id));
  assert.deepEqual(ids('agents'), AGENTS.map((a) => a.id));
});
test('version has a What is New entry', () => {
  assert.equal(JSON.parse(fs.readFileSync('package.json', 'utf8')).version, `${VERSION}.0`);
});
test('walkthrough sample data is separate and read-only', async () => {
  const host = express(); mountSample(host);
  const server = host.listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as any).port}/sample`;
  const tokens = await (await fetch(base + '/tour')).json() as any;
  const headers = { Authorization: `Bearer ${tokens.owner}`, 'Content-Type': 'application/json' };
  assert.equal(((await (await fetch(base + '/api/projects', { headers })).json()) as any)[0].name, 'Sample House');
  assert.equal((await fetch(base + '/api/projects', { method: 'POST', headers, body: '{}' })).status, 403);
  server.close();
});
test('wage rules', () => {
  assert.equal(wageFor(600, 'present', 0, 2), 900);
  assert.equal(wageFor(600, 'present', 1, 0), 525);
  assert.equal(wageFor(600, 'half'), 300);
  assert.equal(wageFor(600, 'absent'), 0);
});
test('procurement and money rules', () => {
  assert.equal(orderQty(100, 30, 20), 50);
  assert.equal(levelBids([{ vendor: 'A', amount: 100000, exclusions: [{ item: 'transport', cost: 8000 }] }, { vendor: 'B', amount: 105000, exclusions: [] }]).lowest, 'B');
  assert.equal(levelBids([{ vendor: 'A', amount: 1, exclusions: [{ item: 'x', cost: null }] }, { vendor: 'B', amount: 2, exclusions: [] }]).needsHuman, true);
  assert.equal(raBill(100000, 60000, 5).net, 38000);
  assert.equal(checkMilestones([{ name: 'a', pct: 60 }, { name: 'b', pct: 50 }]).ok, false);
  assert.equal(checkEntry([{ account: 'Cash', debit: 10, credit: 0 }, { account: 'Sales', debit: 0, credit: 9 }]).ok, false);
});

test('construction flow: roles, isolation, idempotency, conflicts, approval', async () => {
  const owner = (await ok('/auth/register-org', { orgName: 'Test Builders', name: 'Owner', phone: '9000000001', pin: '123456' })).token;
  const other = (await ok('/auth/register-org', { orgName: 'Other', name: 'X', phone: '9000000002', pin: '123456' })).token;
  await ok('/team', { name: 'Sup', phone: '9000000003', pin: '123456', role: 'supervisor' }, owner);
  const sup = (await ok('/auth/login', { phone: '9000000003', pin: '123456' })).token;
  const p = await ok('/projects', { name: 'House', client: 'C', site: 'Hyderabad', start: today, end: today, value: 1000000, template: 'Residential' }, owner);
  const imp = await ok(`/boq/${p.id}/import`, { csv: 'section,item,unit,qty,rate\nBrickwork,"Wall, 9 inch",cum,10,5000\nBrickwork,Bad,cum,x,1' }, owner);
  assert.equal(imp.imported, 0); assert.equal(imp.errors.length, 1);
  await ok(`/boq/${p.id}/import`, { csv: 'Brickwork,"Wall, 9 inch",cum,10,5000' }, owner);
  assert.equal((await ok(`/boq/${p.id}`, undefined, owner)).total, 50000);
  assert.equal((await call(`/boq/${p.id}`, undefined, other)).status, 404);
  const w = await ok('/workers', { name: 'Ravi', phone: '9000000009', skill: 'Mason', rate: 600 }, sup);
  const entry = { projectId: p.id, workerId: w.id, date: today, status: 'present', ot: 2 };
  const a1 = await ok('/attendance', entry, sup), a2 = await ok('/attendance', entry, sup);
  assert.equal(a1.wage, 900); assert.equal(a2.version, a1.version);
  assert.equal((await ok(`/attendance/${p.id}/${today}`, undefined, sup)).length, 1);
  assert.equal((await call('/attendance', { ...entry, ot: 1, baseVersion: 0 }, sup)).status, 409);
  assert.equal((await call('/attendance/approve', { items: [a1] }, sup)).status, 403);
  await ok('/attendance/approve', { items: [a1] }, owner);
  assert.equal((await call('/attendance', { ...entry, ot: 0, baseVersion: 2 }, sup)).status, 409);
  assert.equal((await call('/payments', { workerId: w.id, amount: 901, requestId: 'r1' }, owner)).status, 400);
  await ok('/payments', { workerId: w.id, amount: 500, requestId: 'r2' }, owner);
  await ok('/payments', { workerId: w.id, amount: 500, requestId: 'r2' }, owner);
  assert.equal((await ok('/wages', undefined, owner))[0].due, 400);
  assert.equal((await call(`/milestones/${p.id}`, { list: [{ name: 'a', pct: 110 }] }, owner)).status, 400);
  const findings = await ok('/agents/run', { projectId: p.id }, owner);
  assert.ok(findings.some((x: any) => x.agent === 22 && x.severity === 'ok'));
});

test('labour exchange: two-sided confirmation, privacy, no double booking', async () => {
  const profile = { skills: ['Mason'], area: 'Miyapur', rate: 800, adult: true, consent: true };
  const worker = (await ok('/auth/register-public', { role: 'worker', name: 'Lakshmi', phone: '9111111111', pin: '123456', ...profile }));
  const home = (await ok('/auth/register-public', { role: 'hirer', name: 'Home Owner', phone: '9222222222', pin: '123456' })).token;
  assert.equal((await call('/auth/register-public', { role: 'worker', name: 'Dup', phone: '9111111111', pin: '123456', ...profile })).status, 409);
  assert.equal((await call('/auth/register-public', { role: 'worker', name: 'Kid', phone: '9333333333', pin: '123456', ...profile, adult: false })).status, 400);
  const job = (title: string) => ok('/rozgar/jobs', { title, skill: 'Mason', area: 'Miyapur', rate: 850, date: today, days: 1, positions: 1 }, home);
  const j1 = await job('Wall repair'), j2 = await job('Second job');
  const b = await ok('/rozgar/request', { jobId: j1.id, workerId: worker.user.id }, home);
  assert.equal(b.worker.phone, null);
  assert.equal((await call('/rozgar/respond', { bookingId: b.id, accept: true }, home)).status, 403);
  const message = (await ok('/rozgar/sms', undefined, worker.token)).find((m: any) => m.code);
  const done = await ok('/rozgar/sms-reply', { code: message.code, reply: '1' }, worker.token);
  assert.equal(done.state, 'confirmed'); assert.equal(done.startCode, undefined);
  const hirerView = (await ok('/rozgar/bookings', undefined, home)).find((x: any) => x.id === b.id);
  assert.equal(hirerView.worker.phone, '9111111111');
  const b2 = await ok('/rozgar/apply', { jobId: j2.id }, worker.token);
  assert.equal((await call('/rozgar/respond', { bookingId: b2.id, accept: true }, home)).status, 409);
  await ok('/rozgar/action', { bookingId: b.id, action: 'start', startCode: hirerView.startCode }, worker.token);
  await ok('/rozgar/action', { bookingId: b.id, action: 'complete' }, home);
  await ok('/rozgar/action', { bookingId: b.id, action: 'pay', amount: 850 }, home);
  assert.equal((await ok('/rozgar/action', { bookingId: b.id, action: 'received' }, worker.token)).state, 'closed');
});
