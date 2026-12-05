// `npx tsx scripts/acceptance-report.ts` runs the section 50 list against the real server with invented records
// and writes what was sent, expected and actually answered to docs/acceptance-report.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { openDb } from '../server/db.ts';
import { createApp } from '../server/app.ts';
import { demoAddas } from '../server/practice.ts';

const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'acc-')), 'data.sqlite');
let db = await openDb(file), server: any, base = '';
async function listen() { server = createApp(db, file).listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; }
demoAddas(db); await listen();
async function raw(p: string, body?: unknown, token?: string) {
  const res = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: (await res.json()) as any };
}
async function ok(p: string, body?: unknown, token?: string) { const r = await raw(p, body, token); if (r.status !== 200) throw new Error(`${p} answered ${r.status}: ${r.data.error}`); return r.data; }
const now = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const day = (n: number) => new Date(Date.parse(now) + n * 864e5).toISOString().slice(0, 10);
const pin = '123456';

const rows: string[][] = [];
async function test(name: string, input: string, expected: unknown, run: () => Promise<unknown> | unknown, evidence = 'server answer in this run') {
  let observed: string, status: string;
  try { const o = await run(); observed = JSON.stringify(o); status = observed === JSON.stringify(expected) ? 'Pass' : 'Fail'; }
  catch (e: any) { observed = e.message; status = 'Fail'; }
  rows.push([String(rows.length + 1), name, input, JSON.stringify(expected), observed ?? 'nothing', evidence, status]);
}
const fixed = (name: string, input: string, expected: string, observed: string, status: 'Pass' | 'Fail' | 'Blocked', evidence: string) => rows.push([String(rows.length + 1), name, input, expected, observed, evidence, status]);

// ---- people and one project ----
const owner = (await ok('/auth/register-org', { orgName: 'Acceptance Co', name: 'Owner', phone: '9100000001', pin })).token;
const other = (await ok('/auth/register-org', { orgName: 'Other Co', name: 'Other', phone: '9100000002', pin })).token;
const profile = { skills: ['Mason'], area: 'Miyapur', rate: 800, adult: true, consent: true };
const worker = await ok('/auth/register-public', { role: 'worker', name: 'Ravi', phone: '9100000003', pin, ...profile });
const second = await ok('/auth/register-public', { role: 'worker', name: 'Sunil', phone: '9100000004', pin, ...profile, travel: 'Can relocate' });
const mastri = await ok('/auth/register-public', { role: 'mastri', name: 'Mastri', phone: '9100000005', pin, ...profile, rate: 1000 });
const P = (await ok('/projects', { name: 'House', client: 'Client', site: 'Miyapur', start: day(-30), end: day(120), value: 1000000, template: 'Residential' }, owner)).id;
const staff = await ok('/team', { name: 'Supervisor', phone: '9100000006', pin, role: 'supervisor' }, owner);
const sup = (await ok('/auth/login', { phone: staff.phone, pin })).token;

await test('Independent registration and role permissions', 'A worker signs up and asks for company accounts', ['worker', 403], async () => [worker.user.role, (await raw('/accounts', undefined, worker.token)).status]);
await test('Phone verification status', 'Read the new worker profile', false, async () => (await ok('/rozgar/profile', undefined, worker.token)).phoneVerified);
await test('Tenant isolation', 'Another company asks for this project’s BOQ and measurements', [404, 404], async () => [(await raw(`/boq/${P}`, undefined, other)).status, (await raw(`/measure/${P}`, undefined, other)).status]);
await test('Digital Labour Adda registration', 'A company lists a new adda', 'user-reported', async () => (await ok('/addas', { name: 'Acceptance Adda', state: 'Telangana', district: 'Medchal', city: 'Hyderabad', locality: 'Miyapur' }, owner)).addas.find((a: any) => a.name === 'Acceptance Adda').status);
await test('Same-day worker availability', 'Worker declares "available today"; company searches today', true, async () => { await ok('/rozgar/day', { status: 'today' }, worker.token); return (await ok(`/rozgar/workers?on=${now}`, undefined, owner)).some((w: any) => w.name === 'Ravi'); });
await test('Expiry of stale availability', 'The statement’s expiry time is set in the past', false, async () => { const u = db.get('user', worker.user.id)!; db.put('user', { ...u, profile: { ...u.profile, day: { ...u.profile.day, expiresAt: new Date(Date.now() - 1000).toISOString() } } }); return (await ok(`/rozgar/workers?on=${now}`, undefined, owner)).some((w: any) => w.name === 'Ravi'); }, 'expiry time changed directly in the test database');
const job = await ok('/rozgar/jobs', { title: 'Plaster work', skill: 'Mason', area: 'Miyapur', wage: 900, date: day(3), days: 2, positions: 1 }, owner);
await test('Job search', 'Worker searches mason jobs paying at least 850', ['Plaster work'], async () => (await ok('/rozgar/jobs?skill=Mason&min=850', undefined, worker.token)).map((j: any) => j.title));
await test('Employer search without posting work', 'A company with no job searches masons', true, async () => (await ok('/rozgar/workers?skills=Mason', undefined, other)).length >= 2);
await test('Future and relocation searches', 'Search workers willing to relocate for next week', ['Sunil'], async () => (await ok(`/rozgar/workers?relocate=1&from=${day(7)}`, undefined, owner)).map((w: any) => w.name));
await test('Mastri team creation', 'Mastri invites a worker', ['invited'], async () => { await ok('/rozgar/team/invite', { workerId: second.user.id }, mastri.token); return (await ok('/rozgar/team', undefined, mastri.token)).map((m: any) => m.membership); });
await test('Worker consent', 'The worker accepts membership without delegating', ['active'], async () => { await ok('/rozgar/team/respond', { mastriId: mastri.user.id, accept: true }, second.token); return (await ok('/rozgar/team', undefined, mastri.token)).map((m: any) => m.membership); });
const delegate = (limits: object | null) => ok('/rozgar/team/respond', { mastriId: mastri.user.id, accept: true, delegate: !!limits, ...(limits ? { limits } : {}) }, second.token);
const asMastri = async (n: number, wage = 900) => { const j = await ok('/rozgar/jobs', { title: `Team work ${n}`, skill: 'Mason', area: 'Miyapur', wage, date: day(n), days: 1, positions: 1 }, owner); return (await raw('/rozgar/apply', { jobId: j.id, workerId: second.user.id }, mastri.token)).status; };
await test('Delegated booking authority', 'Worker allows booking at 800 or more; mastri applies for him at 900, then at 700', [200, 403], async () => { await delegate({ minRate: 800 }); return [await asMastri(40), await asMastri(42, 700)]; });
await test('Revoked and expired authority', 'Worker withdraws permission; later grants one that ended yesterday; mastri applies each time', [403, 403], async () => { await delegate(null); const revoked = await asMastri(44); await delegate({ minRate: 800, from: day(-30), until: day(-1) }); return [revoked, await asMastri(46)]; });
await delegate(null);
await test('Unauthorised attendance and wage access', 'Mastri without separate consent opens member earnings', ['Mastri'], async () => (await ok('/rozgar/earnings', undefined, mastri.token)).map((x: any) => x.name));
await test('Bulk recruitment', 'Invite two workers to one job with two places', [200, 200], async () => { const j = await ok('/rozgar/jobs', { title: 'Bulk', skill: 'Mason', area: 'Miyapur', wage: 900, date: day(20), days: 1, positions: 2 }, owner); return [(await raw('/rozgar/request', { workerId: worker.user.id, jobId: j.id }, owner)).status, (await raw('/rozgar/request', { workerId: second.user.id, jobId: j.id }, owner)).status]; });
const linkOffer = await ok('/rozgar/offer', { workerId: worker.user.id, title: 'Site work', skill: 'Mason', area: 'Miyapur', wage: 800, date: now, days: 1, projectId: P }, owner);
await ok('/rozgar/respond', { bookingId: linkOffer.id, accept: true }, worker.token);
await test('Overlapping booking prevention', 'A second company books the same worker for the same day', 409, async () => { const o = await ok('/rozgar/offer', { workerId: worker.user.id, title: 'Clash', skill: 'Mason', area: 'Miyapur', wage: 900, date: now, days: 1 }, other); return (await raw('/rozgar/respond', { bookingId: o.id, accept: true }, worker.token)).status; });
const linked = (await ok('/workers', undefined, owner)).find((w: any) => w.linkedUser === worker.user.id);
await test('Project allocation', 'Accept a booking linked to a project', true, () => !!linked);
let att: any;
await test('Attendance and overtime', 'Present with 2 overtime hours', ['present', 2], async () => { att = await ok('/attendance', { projectId: P, workerId: linked.id, date: now, status: 'present', ot: 2 }, owner); return [att.status, att.ot]; });
await test('Wage calculation', 'Rate 800, present, 2 overtime hours, approved', 1200, async () => { await ok('/attendance/approve', { items: [{ id: att.id, version: att.version }] }, owner); return (await ok('/wages', undefined, owner))[0].due; });
await test('UPI and bank payment instructions', 'Worker saves a UPI ID; company asks for an instruction', [1200, true], async () => { await ok('/pay/prefs', { method: 'upi', upiId: 'ravi.test@demo' }, worker.token); const i = await ok('/pay/instruct', { workerId: linked.id }, owner); return [i.amount, /Nothing has been paid/.test(i.status)]; });
let paid: any;
await test('External payment recording', 'Record 700 paid by UPI with a reference', ['recorded', 500], async () => { paid = await ok('/payments', { workerId: linked.id, amount: 700, method: 'upi', reference: 'ACC-1', requestId: 'acc1' }, owner); return [paid.status, (await ok('/wages', undefined, owner))[0].due]; });
await test('Worker acknowledgement', 'Worker confirms receipt', 'acknowledged', async () => (await ok('/pay/ack', { paymentId: paid.id, received: true }, worker.token))[0].status);
await test('Duplicate payment prevention', 'The same reference is recorded again', 409, async () => (await raw('/payments', { workerId: linked.id, amount: 500, method: 'upi', reference: 'acc-1', requestId: 'acc2' }, owner)).status);
await test('Accurate accounting entries', 'Wages 1200 approved, 700 paid', [1200, 500], async () => { const b = await ok('/accounts', undefined, owner); return [b.profitLoss.totalExpense, b.ageing.payables[0].total]; });
const supplier = await ok('/auth/register-public', { role: 'supplier', name: 'Supplier', phone: '9100000007', pin });
await test('Supplier registration', 'Supplier registers and saves business details', 'Acceptance Traders', async () => (await ok('/supplier/profile', { business: 'Acceptance Traders', categories: 'Cement', area: 'Miyapur' }, supplier.token)).business);
const passed = Object.fromEntries(['licence', 'tax', 'safety', 'finance', 'legal'].map((k) => [k, { result: 'yes', evidence: 'Invented' }]));
await ok('/vendors', { name: 'Acceptance Traders', checks: passed }, owner);
await ok('/vendors', { name: 'Second Traders', checks: passed }, owner);
for (const [vendor, amount] of [['Acceptance Traders', 38000], ['Second Traders', 39000]] as const) await ok(`/reg/quote/${P}`, { enquiry: 'Cement', vendor, amount, leadDays: 3, validTill: day(10) }, owner);
await test('Procurement approval', 'A draft order is made from the plan, then issued by a person', ['draft', 200], async () => { const plan = await ok('/procure/plan/order', { projectId: P, enquiry: 'Cement', vendor: 'Acceptance Traders' }, owner); const po = (await ok(`/reg/po/${P}`, undefined, owner))[0]; return [plan.enquiries[0].ordered, (await raw('/reg-step', { key: 'po', id: po.id, to: 'issued' }, owner)).status]; });
const keeper = await ok('/team', { name: 'Keeper', phone: '9100000008', pin, role: 'storekeeper' }, owner);
const kt = (await ok('/auth/login', { phone: keeper.phone, pin })).token;
await ok(`/stores/${P}/setup`, { keeperId: keeper.id, managerId: (await ok('/me', undefined, owner)).user.id, areaSqft: 1000, leadDays: 5 }, owner);
const cement = 'cement-and-binding-ppc-cement';
const both = async (view: any) => { const m = view.moves.find((x: any) => x.status === 'pending'); let last: any; for (const t of [owner, kt]) { const text = (await ok('/rozgar/sms', undefined, t)).find((s: any) => s.text.includes('Your code') && s.text.includes(`no. ${m.no} by`)).text; last = await ok('/stores/confirm', { id: m.id, code: /Your code (\d{6})/.exec(text)![1] }, t); } return last; };
await both(await ok(`/stores/${P}/move`, { type: 'opening', lines: [{ itemId: cement, qty: 100 }] }, owner));
await test('Goods receipt', 'Receipt of 20 bags on top of 100, confirmed by both persons', 120, async () => (await both(await ok(`/stores/${P}/move`, { type: 'receipt', supplier: 'Acceptance Traders', lines: [{ itemId: cement, qty: 20 }] }, kt))).stock[0].closing);
await test('Inventory reconciliation', 'Issue 40 bags; then try to issue 100 more', [80, 400], async () => { const s = await both(await ok(`/stores/${P}/move`, { type: 'issue', issuedTo: 'Mason', lines: [{ itemId: cement, qty: 40 }] }, kt)); return [s.stock[0].closing, (await raw(`/stores/${P}/move`, { type: 'issue', issuedTo: 'Mason', lines: [{ itemId: cement, qty: 100 }] }, kt)).status]; });
await ok(`/boq/${P}`, { section: 'Brickwork', item: 'Wall', unit: 'cum', qty: 10, rate: 5000 }, owner);
const item = (await ok(`/boq/${P}`, undefined, owner)).items[0];
await test('Measurement Book', 'Supervisor records 8 cum and tries to check it himself; owner checks and approves', [403, 'approved'], async () => { const book = await ok(`/measure/${P}`, { boqId: item.id, location: 'Ground floor', date: now, qty: 8, evidence: 'Joint record 1' }, sup); const e = book.entries[0]; const refused = (await raw('/measure-step', { id: e.id, to: 'checked' }, sup)).status; await ok('/measure-step', { id: e.id, to: 'checked' }, owner); const after = await ok('/measure-step', { id: e.id, to: 'approved' }, owner); return [refused, after.entries[0].status]; });
await test('Running bill certification', 'Certify 40000 (measured value 40000), then try to certify 100000', [200, 409], async () => { const a = await ok(`/bills/${P}`, { workToDate: 40000, retentionPct: 5 }, owner); const first = (await raw('/bill-certify', { id: a.id }, owner)).status; const big = await ok(`/bills/${P}`, { workToDate: 100000, retentionPct: 5 }, owner); return [first, (await raw('/bill-certify', { id: big.id }, owner)).status]; });
let books: any = await ok('/accounts', undefined, owner);
await test('Balanced journals', 'Compare total debits and credits', true, () => books.trial.debit === books.trial.credit);
await test('Trial balance', 'Open the trial balance', true, () => books.trial.debit > 0 && books.trial.debit === books.trial.credit);
await test('Profit and loss', 'Income less expense equals profit', true, () => Math.abs(books.profitLoss.totalIncome - books.profitLoss.totalExpense - books.profitLoss.profit) < 0.01);
await test('Balance sheet reconciliation', 'Assets equal liabilities and equity', true, () => books.balanceSheet.totalAssets === books.balanceSheet.totalLiabilitiesAndEquity);
await test('Cash flow', '700 of wages paid by UPI', -700, () => books.cashStatement.operating);
let agentJob: any;
await test('Agent execution', 'Ask the managing agent for a morning check', true, async () => { agentJob = await ok('/agent/run', { goal: 'Morning check of everything', projectId: P, agents: [1, 2, 7, 8, 14, 22] }, owner); return agentJob.steps.length >= 4; });
await test('Audit detection', 'Independent auditor is part of the job', true, () => JSON.stringify(agentJob).includes('Independent auditor'));
await test('Human approvals', 'Agents propose material actions on practice data; the site supervisor of another company, then a person with no sign-in, try to approve; the owner approves', [true, 404, 401, 200], async () => { const o = (await ok('/auth/register-org', { orgName: 'Practice Co', name: 'Owner', phone: '9100000009', pin })).token; await ok('/practice', {}, o); const [p] = await ok('/projects', undefined, o); const j = await ok('/agent/run', { goal: 'Arrange cement and steel for the next slab', projectId: p.id }, o); if (!j.proposals.length) throw new Error('no proposals'); const x = { id: j.proposals[0].id, approve: true }; return [j.proposals.every((q: any) => q.status === 'pending'), (await raw('/agent/decide', x, sup)).status, (await raw('/agent/decide', x)).status, (await raw('/agent/decide', x, o)).status]; });
await test('Persistent agent jobs', 'Restart the server and read the job', true, async () => { server.closeAllConnections(); await new Promise((r) => server.close(r)); db.flush(); db = await openDb(file); await listen(); return (await ok(`/agent/job/${agentJob.id}`, undefined, owner)).id === agentJob.id; }, 'server stopped and started on the same file');
const pg = process.env.PG_RESULT;
fixed('Database survival after rebuild', 'tests/persistence.test.ts with a PostgreSQL address: a replacement server reads the records', 'records present', pg ?? 'not run in this report', pg ? 'Pass' : 'Blocked', 'local PostgreSQL 16; no hosted database is connected');
fixed('Offline synchronisation', 'Enter attendance without a connection', 'queued and synchronised', 'offline entry is not built', 'Fail', 'docs/requirements-matrix.md');
await test('Backup restoration', 'Download the company copy, delete the project record, restore the copy', [false, true], async () => { const copy = await ok('/backup/export', undefined, owner); db.del('project', P); const gone = !!db.get('project', P); await ok('/backup/restore', copy, owner); return [gone, !!db.get('project', P)]; }, 'record deleted directly in the test database');
await test('Credential recovery', 'Create a recovery code, then set a new PIN with it', [200, 200], async () => { const { code } = await ok('/auth/recovery-code', { current: pin }, worker.token); const r = await raw('/auth/recover', { phone: '9100000003', code, pin: '654321' }); return [r.status, (await raw('/auth/login', { phone: '9100000003', pin: '654321' })).status]; });

// ---- wording coverage ----
const en = fs.readFileSync('src/locales/en.txt', 'utf8').trim().split('\n').map((l) => l.slice(l.indexOf('|') + 1));
const all: string[] = JSON.parse(fs.readFileSync('shared/strings.json', 'utf8'));
const missing = all.filter((s) => !en.includes(s));
fs.writeFileSync('docs/untranslated-strings.txt', `Wording with no bundled translation (${missing.length} of ${all.length} fixed strings). English is shown unless server translation is switched on.\nAll bundled translations are AI drafts and need review by native speakers (docs/translation-review.csv).\n\n${missing.join('\n')}\n`);
fixed('Multilingual coverage', 'Compare fixed wording with the 12 bundled languages', 'all wording translated', `${all.length - missing.length} of ${all.length} strings translated`, missing.length ? 'Fail' : 'Pass', 'docs/untranslated-strings.txt');
const layout = process.env.LAYOUT_RESULT, pdf = process.env.PDF_RESULT;
fixed('Responsive layouts', 'Automated browser run at 320, 360, 390, 430, 768, 1280 and 1920 pixels', 'no overflow, clipped buttons or page errors', layout ?? 'not run in this report', layout ? 'Pass' : 'Blocked', 'headless Chromium; no physical phone');
await test('MCP interoperability', 'The official MCP SDK client lists tools and reads project costs', true, async () => { const client = new Client({ name: 'acceptance', version: '1' }); await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${owner}` } } })); const out: any = await client.callTool({ name: 'project_costs', arguments: { projectId: P } }); await client.close(); return out.isError ? out.content[0].text : true; }, 'SDK client, not a third-party product');
fixed('Complete PDF generation', 'The app’s "Make a fresh PDF" button', 'full screens, none blank', pdf ?? 'not run in this report', pdf ? 'Pass' : 'Blocked', `public/walkthrough/`);

const cell = (s: string) => s.replace(/\|/g, '/').replace(/\n/g, ' ');
const tally = ['Pass', 'Fail', 'Blocked'].map((s) => `${rows.filter((r) => r[6] === s).length} ${s.toLowerCase()}`).join(', ');
fs.writeFileSync('docs/acceptance-report.md', `# Acceptance test report (version 4.0)\n\nRun on ${now} with invented records. **Result of ${rows.length} tests: ${tally}.**\nThe phone-verification, SMS and payment-provider integrations are not connected and none of them is marked as passed. Test 2 passes only in that the app correctly shows a phone as NOT verified. Database, layout and PDF results are taken from separate runs and passed in to this script. Repeat with `npx tsx scripts/acceptance-report.ts`.\n\n| No | Test | Input | Expected | Observed | Evidence | Status |\n|---|---|---|---|---|---|---|\n${rows.map((r) => `| ${r.map(cell).join(' | ')} |`).join('\n')}\n`);
console.log(tally); for (const r of rows.filter((x) => x[6] !== 'Pass')) console.log(r[0], r[1], r[6], r[4].slice(0, 200));
server.closeAllConnections(); server.close(); process.exit(0);
