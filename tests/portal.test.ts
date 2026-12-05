// Outside parties see only what was meant for them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.ts';
import { createApp } from '../server/app.ts';

let server: any, base = '';
before(async () => { server = createApp(await openDb(null)).listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}/api`; });
after(() => { server.closeAllConnections(); server.close(); });
async function call(p: string, body?: unknown, token?: string) {
  const res = await fetch(base + p, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: (await res.json()) as any };
}
const ok = async (p: string, b?: unknown, t?: string) => { const r = await call(p, b, t); assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.data)}`); return r.data; };
const day = (n: number) => new Date(Date.now() + 5.5 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const pin = '123456';
const join = async (role: string, name: string, phone: string) => (await ok('/auth/register-public', { role, name, phone, pin })).token;

test('supplier: enquiry, quotation into the company register, order visible only once issued', async () => {
  const owner = (await ok('/auth/register-org', { orgName: 'Build Co', name: 'Owner', phone: '9400100001', pin })).token;
  const p = (await ok('/projects', { name: 'P', client: 'C', site: 'Miyapur', start: day(-1), end: day(90), value: 100000, template: 'Residential' }, owner)).id;
  const supplier = await join('supplier', 'Sita', '9400100002'), rival = await join('supplier', 'Rival', '9400100003');
  await ok('/supplier/profile', { business: 'Sita Cement', categories: 'Cement', area: 'Miyapur' }, supplier);
  await ok('/supplier/profile', { business: 'Rival Cement', categories: 'Cement', area: 'Miyapur' }, rival);
  const id = (await ok('/suppliers', undefined, owner)).find((s: any) => s.business === 'Sita Cement').id;
  await ok('/supplier/enquiry', { supplierId: id, projectId: p, title: 'Cement lot 1', details: '200 bags', due: day(5) }, owner);
  const [e] = await ok('/supplier/inbox', undefined, supplier);
  assert.equal((await ok('/supplier/inbox', undefined, rival)).length, 0);
  assert.equal((await call('/supplier/quote', { enquiryId: e.id, amount: 1, leadDays: 1, validTill: day(9) }, rival)).status, 404);
  await ok('/supplier/quote', { enquiryId: e.id, amount: 70000, leadDays: 3, validTill: day(9) }, supplier);
  const quotes = await ok(`/reg/quote/${p}`, undefined, owner);
  assert.match(JSON.stringify(quotes), /Sita Cement/);
  for (const path of ['/projects', `/boq/${p}`, '/vendors', '/accounts', '/wages', '/suppliers']) assert.notEqual((await call(path, undefined, supplier)).status, 200, path);
  await ok(`/reg/po/${p}`, { enquiry: 'Cement lot 1', vendor: 'Sita Cement', amount: 70000, due: day(3) }, owner);
  assert.equal((await ok('/supplier/inbox', undefined, supplier))[0].orders.length, 0, 'a draft order is not shown');
});

test('client and consultant: only the shared project, no costs, access can be withdrawn', async () => {
  const owner = (await ok('/auth/register-org', { orgName: 'Site Co', name: 'Owner', phone: '9400200001', pin })).token;
  const make = async (name: string) => (await ok('/projects', { name, client: 'C', site: 'Uppal', start: day(-1), end: day(90), value: 777777, template: 'Residential' }, owner)).id;
  const shared = await make('Shared'); await make('Private');
  const client = await join('client', 'Client', '9400200002'), consultant = await join('consultant', 'Arch', '9400200003');
  assert.deepEqual(await ok('/portal/mine', undefined, client), []);
  await ok('/portal/grant', { projectId: shared, phone: '9400200002' }, owner);
  await ok('/portal/grant', { projectId: shared, phone: '9400200003' }, owner);
  await ok(`/reg/rfi/${shared}`, { type: 'RFI', subject: 'Lintel', to: 'Architect', due: day(3), detail: 'Level?' }, owner);
  const [mine] = await ok('/portal/mine', undefined, client);
  assert.equal(mine.project, 'Shared');
  assert.ok(!JSON.stringify(mine).includes('777777') && !JSON.stringify(mine).includes('Private') && !mine.drawings);
  const [arch] = await ok('/portal/mine', undefined, consultant);
  assert.ok(arch.rfis.length === 1 && !arch.bills);
  const [after_] = await ok('/portal/rfi', { grantId: arch.grantId, rfiId: arch.rfis[0].id, answer: 'FFL + 2100' }, consultant);
  assert.equal(after_.rfis[0].status, 'open', 'a consultant reply does not close the query');
  assert.equal((await call('/portal/remark', { grantId: arch.grantId, text: 'x' }, client)).status, 404);
  for (const path of ['/projects', '/accounts', `/bills/${shared}`, '/rozgar/workers']) assert.notEqual((await call(path, undefined, client)).status, 200, path);
  await ok('/portal/revoke', { id: (await ok('/portal/grants', undefined, owner)).find((g: any) => g.kind === 'client').id }, owner);
  assert.deepEqual(await ok('/portal/mine', undefined, client), []);
});

test('site photos: only a shared photo reaches the client', async () => {
  const owner = (await ok('/auth/register-org', { orgName: 'Photo Co', name: 'Owner', phone: '9400300001', pin })).token;
  const p = (await ok('/projects', { name: 'Photo', client: 'C', site: 'Uppal', start: day(-1), end: day(90), value: 1000, template: 'Residential' }, owner)).id;
  const client = await join('client', 'Client', '9400300002');
  await ok('/portal/grant', { projectId: p, phone: '9400300002' }, owner);
  assert.equal((await call(`/photos/${p}`, { data: 'data:text/html;base64,AAAA', caption: 'x', date: day(0) }, owner)).status, 400);
  const [photo] = await ok(`/photos/${p}`, { data: 'data:image/jpeg;base64,AAAA', caption: 'Footing', date: day(0) }, owner);
  assert.equal((await ok('/portal/mine', undefined, client))[0].photos.length, 0);
  assert.equal((await call(`/photos/${p}`, undefined, client)).status, 403);
  await ok('/photo-share', { id: photo.id }, owner);
  assert.equal((await ok('/portal/mine', undefined, client))[0].photos.length, 1);
});
