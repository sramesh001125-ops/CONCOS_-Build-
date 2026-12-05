// A separate, in-memory copy of the app holding invented data, used only by the walkthrough.
// It never touches the real database, and cannot be changed after it is filled.
import type { Express } from 'express';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.ts';
import { openDb } from './db.ts';

const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

async function build() {
  const app = createApp(await openDb(null));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  const call = async (path: string, body?: unknown, token?: string): Promise<any> => {
    const res = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json();
    if (!res.ok) throw new Error(`Sample data ${path}: ${data.error}`);
    return data;
  };
  try {
    const date = today(), pin = '123456';
    const owner = (await call('/auth/register-org', { orgName: 'Sample Builders', name: 'Sample Owner', phone: '9000000001', pin })).token;
    const p = (await call('/projects', { name: 'Sample House', client: 'Sample Client', site: 'Miyapur', start: date, end: `${Number(date.slice(0, 4)) + 1}-06-30`, value: 1500000, template: 'Residential' }, owner)).id;
    await call(`/boq/${p}`, { section: 'Brickwork', item: '9 inch wall', unit: 'cum', qty: 10, rate: 5000 }, owner);
    const w = (await call('/workers', { name: 'Sample Mason', phone: '9000000009', skill: 'Mason', rate: 600 }, owner)).id;
    await call('/attendance', { projectId: p, workerId: w, date, status: 'present', ot: 2 }, owner);
    await call('/team', { name: 'Sample Supervisor', phone: '9000000002', pin, role: 'supervisor' }, owner);
    const keeper = await call('/team', { name: 'Sample Storekeeper', phone: '9000000003', pin, role: 'storekeeper' }, owner);
    const keeperToken = (await call('/auth/login', { phone: '9000000003', pin })).token;
    const me = (await call('/me', undefined, owner)).user.id;
    await call(`/stores/${p}/setup`, { keeperId: keeper.id, managerId: me, areaSqft: 1200, leadDays: 5 }, owner);
    const cement = 'cement-and-binding-ppc-cement', steel = 'steel-tmt-bar-12-mm';
    const view = await call(`/stores/${p}/move`, { type: 'opening', date, lines: [{ itemId: cement, qty: 120 }, { itemId: steel, qty: 900 }] }, owner);
    for (const t of [owner, keeperToken]) {
      const text = (await call('/rozgar/sms', undefined, t)).find((m: any) => m.text.includes('Your code')).text;
      await call('/stores/confirm', { id: view.moves[0].id, code: /Your code (\d{6})/.exec(text)![1] }, t);
    }
    await call(`/stores/${p}/indent`, { lines: [{ itemId: cement, qty: 100 }], neededBy: date }, keeperToken);
    await call(`/stores/${p}/move`, { type: 'issue', date, lines: [{ itemId: cement, qty: 25 }], issuedTo: 'Sample Mason' }, keeperToken);
    await call(`/milestones/${p}`, { list: [{ name: 'Foundation', pct: 40 }, { name: 'Finishing', pct: 60 }] }, owner);
    await call(`/bills/${p}`, { workToDate: 100000, retentionPct: 5 }, owner);
    await call('/ledger', { date, memo: 'Cement purchase', lines: [{ account: 'Materials', debit: 5000 }, { account: 'Cash', credit: 5000 }] }, owner);
    await call(`/dpr/${p}`, { date, note: 'Brickwork started on ground floor.' }, owner);
    const worker = await call('/auth/register-public', { role: 'worker', name: 'Sample Worker', phone: '9111111111', pin, skills: ['Mason'], area: 'Miyapur', rate: 800, adult: true, consent: true });
    const hirer = (await call('/auth/register-public', { role: 'hirer', name: 'Sample Homeowner', phone: '9222222222', pin })).token;
    const job = await call('/rozgar/jobs', { title: 'Wall repair', skill: 'Mason', area: 'Miyapur', rate: 850, date }, hirer);
    await call('/rozgar/request', { jobId: job.id, workerId: worker.user.id }, hirer);
    await call('/rozgar/jobs', { title: 'Compound wall plaster', skill: 'Mason', area: 'Miyapur', rate: 900, date }, hirer);
    return { app, date, tokens: { owner, worker: worker.token, hirer } };
  } finally { server.close(); }
}

export function mountSample(host: Express) {
  let current: ReturnType<typeof build> | null = null, builtOn = 0;
  // Rebuilt when the day changes or the 12-hour sign-in is close to expiry.
  const get = async () => {
    if (!current || Date.now() - builtOn > 6 * 3600e3 || (await current).date !== today()) { builtOn = Date.now(); current = build().catch((e) => { current = null; throw e; }); }
    return current;
  };
  host.use('/sample', async (req, res, next) => {
    try {
      const s = await get();
      if (req.path === '/tour') return void res.json(s.tokens);
      if (req.method !== 'GET' && req.path !== '/api/agents/run') return void res.status(403).json({ error: 'This is the walkthrough. Sample data cannot be changed.' });
      s.app(req, res, next);
    } catch (e) { next(e); }
  });
}
