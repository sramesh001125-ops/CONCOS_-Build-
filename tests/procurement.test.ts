// Procurement intelligence on one invented project: need, stock, quotations, checks, approval, MCP.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.ts';
import { createApp } from '../server/app.ts';

let server: any, base = '';
before(async () => { server = createApp(await openDb(null)).listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => { server.closeAllConnections(); server.close(); });
async function call(p: string, body?: unknown, token?: string) {
  const res = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: (await res.json()) as any };
}
const ok = async (p: string, b?: unknown, t?: string) => { const r = await call(p, b, t); assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.data)}`); return r.data; };
const day = (n: number) => new Date(Date.now() + 5.5 * 3600e3 + n * 864e5).toISOString().slice(0, 10);

test('plan: levelled and verified recommendation, draft order only on a person approval, readable over MCP', async () => {
  const owner = (await ok('/auth/register-org', { orgName: 'Buy Co', name: 'Owner', phone: '9500000001', pin: '123456' })).token;
  const p = (await ok('/projects', { name: 'Block A', client: 'C', site: 'Miyapur', start: day(-30), end: day(200), value: 2000000, template: 'Residential' }, owner)).id;
  await ok(`/boq/${p}`, { section: 'Concrete', item: 'Cement concrete 1:2:4', unit: 'cum', qty: 40, rate: 6000 }, owner);
  const passed = Object.fromEntries(['licence', 'tax', 'safety', 'finance', 'legal'].map((k) => [k, { result: 'yes', evidence: 'Invented' }]));
  await ok('/vendors', { name: 'Checked Traders', checks: passed }, owner);
  await ok('/vendors', { name: 'Unchecked Traders', checks: {} }, owner);
  const quote = (vendor: string, amount: number, extra = {}) => ok(`/reg/quote/${p}`, { enquiry: 'Cement 200 bags', vendor, amount, leadDays: 3, validTill: day(10), ...extra }, owner);
  await quote('Unchecked Traders', 70000);
  await quote('Checked Traders', 72000, { leftOut: 'Unloading', leftOutCost: 1000 });
  let plan = await ok(`/procure/plan/${p}`, undefined, owner);
  const e = plan.enquiries[0];
  assert.equal(e.recommended, 'Checked Traders', 'the cheaper unchecked vendor is not recommended');
  assert.equal(e.bids.find((b: any) => b.vendor === 'Checked Traders').levelled, 73000);
  assert.ok(e.canDraft && e.checks.every((c: any) => c.result !== 'fail'));
  assert.equal(plan.cost.budget, null); assert.ok(plan.missing.includes('No cost budget approved'));
  assert.equal((await call('/procure/plan/order', { projectId: p, enquiry: e.enquiry, vendor: 'Unchecked Traders' }, owner)).status, 409);
  const other = (await ok('/auth/register-org', { orgName: 'Else', name: 'X', phone: '9500000002', pin: '123456' })).token;
  assert.equal((await call(`/procure/plan/${p}`, undefined, other)).status, 404);

  const mcp = await fetch(base + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${owner}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'procurement_plan', arguments: { projectId: p } } }) });
  const text = await mcp.text();
  assert.equal(mcp.status, 200); assert.ok(text.includes('Checked Traders'), 'the plan is available to an external MCP client');

  plan = await ok('/procure/plan/order', { projectId: p, enquiry: e.enquiry, vendor: 'Checked Traders' }, owner);
  assert.equal(plan.enquiries[0].ordered, 'draft', 'only a draft order is created');
  assert.equal((await call('/procure/plan/order', { projectId: p, enquiry: e.enquiry, vendor: 'Checked Traders' }, owner)).status, 409, 'no duplicate order');
});
