// A separate, in-memory copy of the app holding invented data, used only by the walkthrough.
// It never touches the real database, and cannot be changed after it is filled.
import type { Express } from 'express';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.ts';
import { openDb } from './db.ts';
import { CHECKS } from './agent/checks.ts';
import { seed, caller, today, demoAddas } from './practice.ts';
import { SAMPLE_PHOTO } from './samplephoto.ts';

async function build() {
  const db = await openDb(null);
  demoAddas(db);
  const app = createApp(db);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const call = caller((server.address() as AddressInfo).port);
  try {
    const date = today(), pin = '123456';
    const owner = (await call('/auth/register-org', { orgName: 'Sample Builders', name: 'Sample Owner', phone: '9000000001', pin })).token;
    const s = await seed(call, owner, { pin, name: 'Sample', phones: ['9000000002', '9000000003', '9000000009', '9111111111', '9222222222'],
      more: ['9400000001', '9400000002', '9400000003', '9400000004', '9400000005', '9400000006', '9400000007'] });
    // Naming the agents keeps the walkthrough off any paid model.
    await call('/agent/run', { goal: 'Morning check of everything', projectId: s.projectId, agents: CHECKS.map((a) => a.id) }, owner);
    // The hirer's labour assistant also shows a finished job.
    await call('/agent/run', { goal: 'Need 1 painter in Miyapur tomorrow at 850', agents: [10, 24, 25] }, s.hirer);
    // A second, separate company shows what someone building one house sees.
    const house = (await call('/auth/register-org', { orgName: 'House of Sample Homebuilder', name: 'Sample Homebuilder', phone: '9333333333', pin })).token;
    const day = (n: number) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10);
    const mine = (await call('/projects', { name: 'Sample Family House', client: 'Self', site: 'Kondapur', start: day(-40), end: day(150), value: 4200000, template: 'Residential' }, house)).id;
    await call(`/reg/task/${mine}`, { name: 'Foundation', start: day(-40), end: day(-10), progress: 100 }, house);
    await call(`/reg/task/${mine}`, { name: 'Ground floor masonry', start: day(-9), end: day(20), progress: 35 }, house);
    const mason = (await call('/workers', { name: 'Sample Raju', phone: '9333333334', skill: 'Mason', rate: 900 }, house)).id;
    await call('/attendance', { projectId: mine, workerId: mason, date, status: 'present' }, house);
    // An invented supplier, client and consultant, and the records they can see.
    const join = async (role: string, name: string, phone: string) => (await call('/auth/register-public', { role, name, phone, pin })).token;
    const supplier = await join('supplier', 'Sample Supplier', '9555500001'), client = await join('client', 'Sample Client', '9555500002'), consultant = await join('consultant', 'Sample Architect', '9555500003');
    await call('/supplier/profile', { business: 'Sample Cement Depot', categories: 'Cement, sand, mixer hire', area: 'Miyapur' }, supplier);
    await call('/supplier/item', { name: 'Cement OPC 53', unit: 'bag', rate: 390 }, supplier);
    await call('/supplier/item', { name: 'Concrete mixer', unit: 'day', rate: 900, kind: 'rental' }, supplier);
    const listed = (await call('/suppliers', undefined, owner))[0];
    await call('/supplier/enquiry', { supplierId: listed.id, projectId: s.projectId, title: 'Cement second lot', details: '200 bags to site', due: day(5) }, owner);
    const [enquiry] = await call('/supplier/inbox', undefined, supplier);
    await call('/supplier/quote', { enquiryId: enquiry.id, amount: 76000, leadDays: 3, validTill: day(15) }, supplier);
    const [photo] = await call(`/photos/${s.projectId}`, { data: SAMPLE_PHOTO, caption: 'Sample drawing of columns', date }, owner);
    await call('/photo-share', { id: photo.id }, owner);
    await call('/portal/grant', { projectId: s.projectId, phone: '9555500002' }, owner);
    await call('/portal/grant', { projectId: s.projectId, phone: '9555500003' }, owner);
    await call(`/reg/rfi/${s.projectId}`, { type: 'RFI', subject: 'Lintel level on ground floor', to: 'Architect', due: day(3), detail: 'Confirm the lintel level.' }, owner);
    await call(`/reg/warranty/${s.projectId}`, { asset: 'Waterproofing of sump', vendor: 'Sample applicator', from: date, till: day(720) }, owner);
    await call(`/reg/service/${s.projectId}`, { type: 'Scheduled service', subject: 'Pump service', due: day(90), cost: 1500 }, owner);
    await call(`/reg/environment/${s.projectId}`, { type: 'Water', date, quantity: 12, unit: 'kl', source: 'Meter' }, owner);
    return { app, date, tokens: { owner, worker: s.worker, hirer: s.hirer, house, mastri: s.mastri, supplier, client, consultant } };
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
      if (req.method !== 'GET') return void res.status(403).json({ error: 'This is the walkthrough. Sample data cannot be changed.' });
      s.app(req, res, next);
    } catch (e) { next(e); }
  });
}
