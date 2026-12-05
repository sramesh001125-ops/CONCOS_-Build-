// An independent MCP client library (the official SDK client) connects, lists the tools and calls them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { openDb } from '../server/db.ts';
import { createApp } from '../server/app.ts';

let server: any, base = '';
before(async () => { server = createApp(await openDb(null)).listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => { server.closeAllConnections(); server.close(); });
const ok = async (p: string, body: unknown, token?: string) => {
  const r = await fetch(`${base}/api${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const d: any = await r.json(); assert.equal(r.status, 200, JSON.stringify(d)); return d;
};
async function connect(token?: string) {
  const client = new Client({ name: 'buildcose-test-client', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: token ? { Authorization: `Bearer ${token}` } : {} } }));
  return client;
}

test('SDK client: lists tools, reads own data, is refused for another company and without sign-in', async () => {
  const owner = (await ok('/auth/register-org', { orgName: 'M', name: 'O', phone: '9600100001', pin: '123456' })).token;
  const other = (await ok('/auth/register-org', { orgName: 'N', name: 'P', phone: '9600100002', pin: '123456' })).token;
  const p = (await ok('/projects', { name: 'MCP House', client: 'C', site: 'Miyapur', start: '2026-12-01', end: '2027-03-01', value: 500000, template: 'Residential' }, owner)).id;
  const client = await connect(owner);
  const names = (await client.listTools()).tools.map((t) => t.name);
  for (const n of ['project_summary', 'boq_lines', 'procurement_plan', 'level_bids', 'workforce_search', 'project_costs', 'run_agent', 'get_job']) assert.ok(names.includes(n), n);
  assert.ok(!names.some((n) => /approve|pay|order/.test(n)), 'no tool approves, pays or orders');
  for (const [name, args] of [['project_summary', { projectId: p }], ['boq_lines', { projectId: p }], ['procurement_plan', { projectId: p }], ['project_costs', { projectId: p }], ['workforce_search', { skills: 'Mason' }]] as const) {
    const out: any = await client.callTool({ name, arguments: args });
    assert.ok(!out.isError, `${name}: ${JSON.stringify(out.content)}`);
  }
  const stranger = await connect(other);
  assert.equal(((await stranger.callTool({ name: 'project_costs', arguments: { projectId: p } })) as any).isError, true);
  await assert.rejects(connect());
});
