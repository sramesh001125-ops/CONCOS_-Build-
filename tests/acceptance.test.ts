import { mkdtempSync, writeFileSync, readFileSync, unlinkSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { recover, snapshot } from '../server/backup.ts';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.ts';
import { createApp } from '../server/app.ts';
import { GROUPS, MODULES, AGENTS } from '../shared/catalog.ts';
import fs from 'node:fs';
import express from 'express';
import { VERSION } from '../shared/changelog.ts';
import { mountSample } from '../server/sample.ts';
import { translateRoutes, catalogue } from '../server/translate.ts';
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
  assert.ok(fs.existsSync(`public/walkthrough/BuildCOSE_Walkthrough_v${VERSION}.pdf`), 'ready walkthrough PDF for this version');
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
  const findings = (await ok('/agent/run', { projectId: p.id, agents: [22] }, owner)).steps[0].findings;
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

test('stores: two confirmations, no negative stock, indent limits, forecast', async () => {
  const owner = (await ok('/auth/register-org', { orgName: 'Store Co', name: 'Owner', phone: '9400000001', pin: '123456' })).token;
  const me = (await ok('/me', undefined, owner)).user.id;
  const keeper = await ok('/team', { name: 'Keeper', phone: '9400000002', pin: '123456', role: 'storekeeper' }, owner);
  const kt = (await ok('/auth/login', { phone: '9400000002', pin: '123456' })).token;
  const p = await ok('/projects', { name: 'Block', client: 'C', site: 'S', start: today, end: '2030-01-01', value: 100, template: 'Residential' }, owner);
  const cement = 'cement-and-binding-ppc-cement';
  const move = (type: string, qty: number, extra: object = {}, token = kt) => call(`/stores/${p.id}/move`, { type, lines: [{ itemId: cement, qty }], ...extra }, token);
  assert.equal((await move('receipt', 10)).status, 400); // persons not chosen yet
  assert.equal((await call(`/stores/${p.id}/setup`, { keeperId: me, managerId: me, areaSqft: 1000 }, owner)).status, 400);
  await ok(`/stores/${p.id}/setup`, { keeperId: keeper.id, managerId: me, areaSqft: 1000, leadDays: 5 }, owner);
  assert.equal((await move('opening', 50)).status, 403);
  const codeOf = async (token: string, no: number) => {
    const text = (await ok('/rozgar/sms', undefined, token)).find((m: any) => m.text.includes(`no. ${no} by`)).text;
    return /Your code (\d{6})/.exec(text)![1];
  };
  const confirmBoth = async (view: any) => {
    const m = view.moves[0];
    await ok('/stores/confirm', { id: m.id, code: await codeOf(owner, m.no) }, owner);
    return ok('/stores/confirm', { id: m.id, code: await codeOf(kt, m.no) }, kt);
  };
  const first = (await move('opening', 50, {}, owner)).data;
  assert.ok(!JSON.stringify(first).includes('codes'));
  const half = await ok('/stores/confirm', { id: first.moves[0].id, code: await codeOf(owner, 1) }, owner);
  assert.equal(half.stock.length, 0); // one confirmation changes nothing
  assert.equal((await call('/stores/confirm', { id: first.moves[0].id, code: '000000' }, kt)).status, 400);
  const full = await ok('/stores/confirm', { id: first.moves[0].id, code: await codeOf(kt, 1) }, kt);
  assert.equal(full.stock[0].closing, 50);
  assert.equal((await move('issue', 60, { issuedTo: 'Mason' })).status, 400);
  await ok(`/stores/${p.id}/move`, { type: 'issue', issuedTo: 'Mason', lines: [{ itemId: cement, qty: 40 }] }, kt);
  assert.equal((await move('issue', 20, { issuedTo: 'Mason' })).status, 400); // waiting issue is held back

  const indent = (await ok(`/stores/${p.id}/indent`, { lines: [{ itemId: cement, qty: 100 }], neededBy: today }, kt)).indents[0];
  assert.equal((await call('/stores/indent-decide', { id: indent.id, approve: true }, kt)).status, 403);
  await ok('/stores/indent-decide', { id: indent.id, approve: true, qty: { [cement]: 80 } }, owner);
  assert.equal((await move('receipt', 90, { indentId: indent.id })).status, 400);
  const received = await confirmBoth((await move('receipt', 80, { indentId: indent.id })).data);
  assert.equal(received.indents[0].status, 'closed');
  assert.equal(received.stock[0].closing, 130);
  const c = received.forecast.find((f: any) => f.key === 'cement');
  assert.equal(c.totalNeed, 400);
  assert.ok(c.daysLeft > 0);
  assert.equal(received.forecast.find((f: any) => f.key === 'paint').level, 'ok'); // never received: no alarm
  const reg = await ok(`/stores/${p.id}/register/${today}`, undefined, owner);
  assert.deepEqual([reg[0].received, reg[0].closing], [130, 130]);

  const bad = (await move('return', 1)).data.moves[0];
  for (let i = 0; i < 5; i++) await call('/stores/confirm', { id: bad.id, code: '1' }, kt);
  assert.equal((await ok(`/stores/${p.id}`, undefined, kt)).moves.find((m: any) => m.id === bad.id).status, 'cancelled');

  const other = (await ok('/auth/register-org', { orgName: 'Else', name: 'X', phone: '9400000009', pin: '123456' })).token;
  assert.notEqual((await call(`/stores/${p.id}`, undefined, other)).status, 200);

  // backup
  assert.equal((await call('/backup/export', undefined, kt)).status, 403);
  const file = await ok('/backup/export', undefined, owner);
  assert.ok(!/"(pin|codes|token)"/.test(JSON.stringify(file)));
  assert.equal((await ok('/backup/restore', file, owner)).added, 0);
  assert.equal((await ok('/backup/restore', file, other)).added, 0); // cannot take over existing records
});

test('backup copies: made when changed, brought back when the database is missing', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bc-'));
  const file = path.join(dir, 'x.sqlite');
  writeFileSync(file, 'one');
  const name = snapshot(file);
  assert.ok(name);
  assert.equal(snapshot(file), null);
  unlinkSync(file);
  assert.equal(recover(file), name);
  assert.equal(readFileSync(file, 'utf8'), 'one');
  rmSync(dir, { recursive: true });
});

async function org(phone: string) {
  const owner = (await ok('/auth/register-org', { orgName: `Org ${phone}`, name: 'Owner', phone, pin: '123456' })).token;
  const p = await ok('/projects', { name: 'Site', client: 'C', site: 'Miyapur', start: today, end: '2027-12-31', value: 1000000, template: 'Residential' }, owner);
  return { owner, pid: p.id };
}
const day = (n: number) => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
const pass = { checks: Object.fromEntries(['licence', 'tax', 'safety', 'finance', 'legal'].map((k) => [k, { result: 'yes', evidence: 'doc' }])) };

test('registers: role checks, maker cannot approve own record, wrong input refused', async () => {
  const { owner, pid } = await org('9871230001');
  await ok('/team', { name: 'Eng', phone: '9871230002', pin: '123456', role: 'engineer' }, owner);
  const eng = (await ok('/auth/login', { phone: '9871230002', pin: '123456' })).token;
  const body = { title: 'Extra room', reason: 'Client asked', amount: 50000, days: 10 };
  const [x] = await ok(`/reg/change/${pid}`, body, eng);
  assert.equal((await call('/reg-step', { key: 'change', id: x.id, to: 'approved' }, eng)).status, 403);
  await ok('/reg-step', { key: 'change', id: x.id, to: 'approved' }, owner);
  const [mine] = await ok(`/reg/change/${pid}`, body, owner);
  assert.equal((await call('/reg-step', { key: 'change', id: mine.id, to: 'approved' }, owner)).status, 403);
  assert.equal((await call(`/reg/change/${pid}`, { ...body, amount: 'lots' }, owner)).status, 400);
  assert.equal((await call(`/reg/__proto__/${pid}`, body, owner)).status, 404);
  const other = await org('9871230003');
  assert.equal((await call(`/reg/change/${pid}`, undefined, other.owner)).status, 404);
  for (const key of ['lead', 'tender', 'task', 'drawing', 'rfi', 'subcontract', 'quote', 'po', 'equipment', 'quality', 'safety', 'cash', 'handover', 'compliance']) await ok(`/reg/${key}/${pid}`, undefined, owner);
  const report = await ok(`/report/${pid}`, undefined, owner);
  assert.equal(report.money.revisedContract, 1050000);
  assert.equal((await ok(`/report/${pid}`, undefined, eng)).money, null);
});

test('dashboard: own records only, money only for money roles, indent approvals counted', async () => {
  const { owner, pid } = await org('9700000080');
  await ok('/team', { name: 'Eng', phone: '9700000081', pin: '123456', role: 'engineer' }, owner);
  const eng = (await ok('/auth/login', { phone: '9700000081', pin: '123456' })).token;
  const d = await ok('/dashboard', undefined, owner);
  assert.equal(d.kpi.activeProjects, 1);
  assert.deepEqual(d.portfolio.map((p: any) => p.id), [pid]);
  assert.equal(d.portfolio[0].state, 'No schedule yet');
  assert.equal(d.kpi.approvals, 0);
  const e = await ok('/dashboard', undefined, eng);
  assert.ok(e.kpi.receivables == null && e.kpi.payables == null && e.kpi.budgetVariance == null, 'engineer must not see money');
  const worker = (await ok('/auth/register-public', { name: 'W', phone: '9700000082', pin: '123456', role: 'worker', skill: 'Mason', area: 'Miyapur', rate: 800, adult: true, consent: true, skills: ['Mason'] })).token;
  assert.equal((await call('/dashboard', undefined, worker)).status, 403);
});

test('agents: propose only, approval runs once through the normal rules, never repeated', async () => {
  const { owner, pid } = await org('9700000010');
  for (const v of ['Alpha', 'Beta']) await ok('/vendors', { name: v, ...pass }, owner);
  for (const [vendor, amount] of [['Alpha', 76000], ['Beta', 77000]] as const) await ok(`/reg/quote/${pid}`, { enquiry: 'Cement', vendor, amount, leadDays: 3, validTill: day(10) }, owner);
  const job = await ok('/agent/run', { goal: 'Compare quotations and pick a vendor', projectId: pid }, owner);
  assert.deepEqual(job.steps.map((s: any) => s.agent), [13, 12, 22]);
  assert.equal(job.status, 'awaiting_approval');
  assert.equal((await ok(`/reg/po/${pid}`, undefined, owner)).length, 0, 'nothing ordered before approval');
  const p = job.proposals[0];
  assert.ok(p.sources.length && p.confidence > 0);
  const again = await ok('/agent/run', { goal: 'Compare quotations', projectId: pid }, owner);
  assert.equal(again.proposals.length, 0, 'same action is not proposed twice');
  const other = await org('9700000011');
  assert.equal((await call('/agent/decide', { id: p.id, approve: true }, other.owner)).status, 404);
  await ok('/agent/decide', { id: p.id, approve: true }, owner);
  assert.equal((await call('/agent/decide', { id: p.id, approve: true }, owner)).status, 409);
  const orders = await ok(`/reg/po/${pid}`, undefined, owner);
  assert.equal(orders.length, 1); assert.equal(orders[0].vendor, 'Alpha'); assert.equal(orders[0].status, 'draft');
  assert.equal((await ok(`/agent/job/${job.id}`, undefined, owner)).status, 'done');
});

test('agents: pause, resume, retry after a failure, late delivery follow-up', async () => {
  const { owner, pid } = await org('9700000020');
  const paused = await ok('/agent/run', { goal: 'Morning check of everything', projectId: pid, stopAfter: 2 }, owner);
  assert.equal(paused.status, 'paused');
  const firstTwo = paused.steps.slice(0, 2).map((s: any) => s.attempts);
  const resumed = await ok('/agent/resume', { id: paused.id }, owner);
  assert.notEqual(resumed.status, 'paused');
  assert.deepEqual(resumed.steps.slice(0, 2).map((s: any) => s.attempts), firstTwo, 'finished steps are not run again');
  assert.ok(resumed.steps.every((s: any) => s.status === 'done'), JSON.stringify(resumed.steps.filter((s: any) => s.status !== 'done')));
  const retried = await ok('/agent/run', { agents: [14], projectId: pid, failOnce: 14 }, owner);
  assert.equal(retried.steps[0].attempts, 2); assert.equal(retried.steps[0].status, 'done');
  await ok(`/reg/po/${pid}`, { enquiry: 'Steel', vendor: 'Alpha', amount: 1000, due: day(-2) }, owner);
  const [po] = await ok(`/reg/po/${pid}`, undefined, owner);
  await ok('/reg-step', { key: 'po', id: po.id, to: 'issued' }, owner);
  const late = await ok('/agent/resume', { id: retried.id, recheck: true }, owner);
  assert.equal(late.proposals.length, 1);
  await ok('/agent/decide', { id: late.proposals[0].id, approve: true }, owner);
  assert.equal((await ok('/agent/overview', undefined, owner)).messages.length, 1);
});

test('labour agents: plain words to job post to worker request; workers see only labour agents', async () => {
  const { owner } = await org('9700000030');
  const worker = await ok('/auth/register-public', { role: 'worker', name: 'Anil', phone: '9700000031', pin: '123456', skills: ['Welder'], area: 'Uppal', rate: 900, adult: true, consent: true });
  const first = await ok('/agent/run', { goal: `Need 1 welder in Uppal tomorrow at 950` }, owner);
  const post = first.proposals.find((p: any) => p.title.startsWith('Post work'));
  assert.ok(post, JSON.stringify(first.steps));
  await ok('/agent/decide', { id: post.id, approve: true }, owner);
  const match = await ok('/agent/run', { agents: [9] }, owner);
  const send = match.proposals.find((p: any) => p.title.includes('Anil'));
  assert.ok(send, JSON.stringify(match.steps));
  await ok('/agent/decide', { id: send.id, approve: true }, owner);
  const bookings = await ok('/rozgar/bookings', undefined, worker.token);
  assert.equal(bookings.length, 1); assert.equal(bookings[0].state, 'requested');
  const vague = await ok('/agent/run', { goal: 'need a painter' }, owner);
  assert.equal(vague.proposals.length, 0, 'missing facts are asked for, not guessed');
  const asWorker = await ok('/agent/run', { goal: 'Morning check of everything' }, worker.token);
  assert.deepEqual(asWorker.steps.filter((s: any) => s.status === 'done').map((s: any) => s.agent), [9, 24]);
});

test('every agent runs on the sample data without failing', async () => {
  const host = express(); mountSample(host);
  const s = host.listen(0); const root = `http://127.0.0.1:${(s.address() as any).port}/sample`;
  try {
    const { owner } = (await (await fetch(`${root}/tour`)).json()) as any;
    const get = async (p: string) => (await fetch(`${root}/api${p}`, { headers: { Authorization: `Bearer ${owner}` } })).json() as any;
    const view = await get('/agent/overview');
    const job = await get(`/agent/job/${view.jobs[0].id}`);
    assert.equal(job.steps.length, 24);
    assert.deepEqual(job.steps.filter((x: any) => x.status !== 'done').map((x: any) => `${x.name}: ${x.error}`), []);
    assert.ok(job.proposals.length >= 5, `${job.proposals.length} proposals`);
    assert.ok(job.steps.every((x: any) => x.findings.length));
  } finally { s.close(); }
});

test('MCP: needs sign-in, lists tools, runs a job, has no approval tool', async () => {
  const { owner, pid } = await org('9700000040');
  const url = new URL(base.replace(/\/api$/, '/mcp'));
  const { Client, StreamableHTTPClientTransport } = await import('@modelcontextprotocol/client');
  assert.equal((await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${owner}` } } }));
  const names = (await client.listTools()).tools.map((t) => t.name);
  assert.ok(names.includes('start_job') && !names.some((n) => /approve|decide/.test(n)));
  const out: any = await client.callTool({ name: 'start_job', arguments: { goal: 'check stock and deliveries', projectId: pid } });
  assert.ok(out.structuredContent.steps.length > 1);
  const level: any = await client.callTool({ name: 'level_bids', arguments: { bids: [{ vendor: 'A', amount: 10, leadDays: 1, exclusions: [{ item: 'x', cost: null }] }, { vendor: 'B', amount: 12, leadDays: 1, exclusions: [] }] } });
  assert.equal(level.structuredContent.calculated.needsHuman, true);
  assert.equal(level.structuredContent.humanReviewRequired, true);
  await client.close();
});

test('bid documents: cited result, people approve, other organisations cannot see it', async () => {
  process.env.JOBS_DIR = mkdtempSync(path.join(os.tmpdir(), 'pj-'));
  const { owner } = await org('9700000050');
  const samples = await ok('/procure/samples', undefined, owner);
  assert.equal(samples.length, 2);
  const job = await ok('/procure/start', { sample: 'alpha-switchgear', goal: 'Pick a vendor for the switchgear package, order by 2026-12-15' }, owner);
  assert.ok(job.decision.ranking.length >= 3);
  assert.equal(job.verification.citationsFailed.length, 0);
  assert.ok(job.actions.some((a: any) => a.status === 'awaiting_approval'));
  const other = await org('9700000051');
  assert.equal((await call(`/procure/job/${job.id}`, undefined, other.owner)).status, 404);
  const act = job.actions.find((a: any) => a.status === 'awaiting_approval');
  const done = await ok('/procure/decide', { id: job.id, actionId: act.id, approve: true }, owner);
  assert.equal(done.actions.find((a: any) => a.id === act.id).status, 'approved');
  rmSync(process.env.JOBS_DIR, { recursive: true });
});

test('practice data: only for an empty company, and gives the agents work to do', async () => {
  const owner = (await ok('/auth/register-org', { orgName: 'Practice Co', name: 'Owner', phone: '9700000060', pin: '123456' })).token;
  await ok('/practice', {}, owner);
  assert.equal((await call('/practice', {}, owner)).status, 409);
  const [p] = await ok('/projects', undefined, owner);
  const job = await ok('/agent/run', { goal: 'Arrange cement and steel for the next slab', projectId: p.id }, owner);
  const titles = job.proposals.map((x: any) => x.title).join(' | ');
  assert.ok(/Raise indent.*cement/i.test(titles) && /purchase order/i.test(titles) && /Follow up/.test(titles), titles + JSON.stringify(job.steps));
  for (const x of job.proposals) await ok('/agent/decide', { id: x.id, approve: true }, owner);
  assert.deepEqual((await ok('/agent/overview', undefined, owner)).approvals, []);
});

test('languages: every locale has the same numbered entries and keeps the brand names', () => {
  const read = (c: string) => readFileSync(`src/locales/${c}.txt`, 'utf8').trim().split('\n').map((l) => [l.slice(0, l.indexOf('|')), l.slice(l.indexOf('|') + 1)]);
  const en = read('en');
  for (const code of ['hi', 'te', 'ta', 'ml', 'kn', 'mr', 'bn', 'gu', 'pa', 'or', 'ur']) {
    const own = read(code);
    assert.deepEqual(own.map((x) => x[0]), en.map((x) => x[0]), code);
    own.forEach(([id, text], i) => {
      assert.ok(text.trim(), `${code} ${id} is empty`);
      for (const brand of ['BuildCOSE', 'RaMYOS']) if (en[i][1].includes(brand)) assert.ok(text.includes(brand), `${code} ${id} must keep ${brand}`);
    });
  }
});

test('languages: server translation sends only fixed wording and drops broken results', async () => {
  const db = await openDb(null), router = express.Router(), prompts: string[] = [];
  const fixed = catalogue();
  const generate = async (prompt: string) => {
    prompts.push(prompt);
    const batch = JSON.parse(prompt.slice(prompt.indexOf('\n') + 1)) as { i: number; s: string }[];
    // A stand-in model that loses every {0}.
    return { text: JSON.stringify({ items: batch.map((x) => ({ i: x.i, t: 'x' })) }), inputTokens: 1, outputTokens: 1 };
  };
  translateRoutes(db, router, () => generate);
  const app = express(); app.use('/api', router);
  const s = app.listen(0); const url = `http://127.0.0.1:${(s.address() as any).port}/api/i18n/`;
  try {
    assert.equal((await fetch(url + 'xx')).status, 404);
    await fetch(url + 'ta');
    let got: any;
    for (let i = 0; i < 100; i++) { got = await (await fetch(url + 'ta')).json(); if (!got.filling) break; await new Promise((r) => setTimeout(r, 50)); }
    const keys = Object.keys(got.entries);
    assert.ok(keys.length > 500 && keys.every((k) => fixed.includes(k) && !/\{\d\}/.test(k)));
    assert.ok(prompts.every((p) => JSON.parse(p.slice(p.indexOf('\n') + 1)).every((x: any) => fixed.includes(x.s))));
  } finally { s.close(); }
});

test('accounts: records post themselves once, statements balance, roles are enforced', async () => {
  const owner = (await ok('/auth/register-org', { orgName: 'Books Co', name: 'Owner', phone: '9351740001', pin: '123456' })).token;
  const p = await ok('/projects', { name: 'Tower', client: 'Client A', site: 'S', start: today, end: '2030-01-01', value: 100000, template: 'Residential' }, owner);
  const w = await ok('/workers', { name: 'Ravi', phone: '9351740002', skill: 'Mason', rate: 800 }, owner);
  const a = await ok('/attendance', { projectId: p.id, workerId: w.id, date: today, status: 'present' }, owner);
  const bill = await ok(`/bills/${p.id}`, { workToDate: 10000, retentionPct: 5 }, owner);
  let books = await ok('/accounts', undefined, owner);
  assert.equal(books.profitLoss.totalIncome, 0); // nothing counts before approval
  assert.equal(books.profitLoss.totalExpense, 0);
  await ok('/attendance/approve', { items: [{ id: a.id, version: a.version }] }, owner);
  // v4: certification needs approved measurements, checked by someone other than the measurer.
  assert.equal((await call('/bill-certify', { id: bill.id }, owner)).status, 409);
  const item = (await ok(`/boq/${p.id}`, { section: 'S', item: 'Wall', unit: 'cum', qty: 4, rate: 5000 }, owner)).items[0];
  await ok('/team', { name: 'Site Engineer', phone: '9351740077', pin: '123456', role: 'engineer' }, owner);
  const engineer = (await ok('/auth/login', { phone: '9351740077', pin: '123456' })).token;
  assert.equal((await call(`/measure/${p.id}`, { boqId: item.id, location: 'L', date: today, qty: 5 }, engineer)).status, 409, 'no billing beyond the BOQ without a variation');
  const [entry] = (await ok(`/measure/${p.id}`, { boqId: item.id, location: 'Ground floor', date: today, nos: 2, length: 1, breadth: 1, height: 1, evidence: 'Joint record 1' }, engineer)).entries;
  assert.equal(entry.qty, 2);
  assert.equal((await call('/measure-step', { id: entry.id, to: 'checked' }, engineer)).status, 403, 'the measurer cannot check');
  await ok('/measure-step', { id: entry.id, to: 'checked' }, owner);
  await ok('/measure-step', { id: entry.id, to: 'approved' }, owner);
  await ok('/bill-certify', { id: bill.id }, owner);
  assert.equal((await call('/bill-certify', { id: bill.id }, owner)).status, 409);
  const voucher = { requestId: 'v1', kind: 'expense', category: 'Fuel', amount: 1000, gstPct: 18, tdsPct: 2, date: today, projectId: p.id, paid: 'later', party: 'Pump' };
  await ok('/accounts/voucher', voucher, owner);
  books = await ok('/accounts/voucher', voucher, owner); // the same request is recorded once
  assert.equal(books.profitLoss.totalIncome, 10000);
  assert.equal(books.profitLoss.totalExpense, 1800);
  assert.equal(books.trial.debit, books.trial.credit);
  assert.equal(books.balanceSheet.totalAssets, books.balanceSheet.totalLiabilitiesAndEquity);
  assert.equal(books.receivables.find((x: any) => x.party === 'Client A').amount, 10000);
  assert.equal(books.payables.find((x: any) => x.party === 'Pump').amount, 1160);
  await ok('/accounts/category', { name: 'Security guard', type: 'expense' }, owner);
  const budget = await ok('/accounts/budget', { projectId: p.id, category: 'Fuel', amount: 900 }, owner);
  assert.equal(budget.budget.find((x: any) => x.category === 'Fuel').left, -100);
  assert.equal((await call('/accounts/voucher', { ...voucher, requestId: 'v2', category: 'Cash' }, owner)).status, 400);
  await ok('/team', { name: 'Sup', phone: '9351740003', pin: '123456', role: 'supervisor' }, owner);
  const sup = (await ok('/auth/login', { phone: '9351740003', pin: '123456' })).token;
  assert.equal((await call('/accounts', undefined, sup)).status, 403);
  const other = (await ok('/auth/register-org', { orgName: 'Other Books', name: 'O', phone: '9351740004', pin: '123456' })).token;
  assert.equal((await ok('/accounts', undefined, other)).journal.length, 0);
  assert.equal((await call(`/accounts?projectId=${p.id}`, undefined, other)).status, 404);
});

test('workforce exchange: browse, shortlist and a private work offer with terms', async () => {
  const profile = { skills: ['Painter'], area: 'Uppal', rate: 700, experience: 6, adult: true, consent: true };
  const w = await ok('/auth/register-public', { role: 'worker', name: 'Devi', phone: '9650000001', pin: '123456', ...profile });
  const boss = (await ok('/auth/register-public', { role: 'hirer', name: 'Employer', phone: '9650000002', pin: '123456' })).token;
  const stranger = (await ok('/auth/register-public', { role: 'worker', name: 'Other', phone: '9650000003', pin: '123456', ...profile }));
  const card = (await ok('/rozgar/workers', undefined, boss)).find((x: any) => x.id === w.user.id);
  assert.equal(card.experience, 6);
  assert.ok(!JSON.stringify(card).includes('9650000001'));
  await ok('/rozgar/saved', { kind: 'worker', ref: w.user.id }, boss);
  assert.equal((await ok('/rozgar/saved', undefined, boss)).length, 1);
  assert.equal((await ok('/rozgar/saved', undefined, stranger.token)).length, 0);
  const offer = await ok('/rozgar/offer', { workerId: w.user.id, title: 'Paint two rooms', type: 'contract', skill: 'Painter', area: 'Uppal', rate: 750, date: today, days: 120, details: 'Tea and lunch given' }, boss);
  assert.equal(offer.state, 'requested');
  assert.equal(offer.job.details, 'Tea and lunch given');
  assert.ok(!(await ok('/rozgar/jobs', undefined, stranger.token)).some((j: any) => j.title === 'Paint two rooms'));
  assert.equal((await call('/rozgar/apply', { jobId: offer.jobId }, stranger.token)).status, 404);
  assert.equal((await ok('/rozgar/respond', { bookingId: offer.id, accept: true }, w.token)).state, 'confirmed');
});
