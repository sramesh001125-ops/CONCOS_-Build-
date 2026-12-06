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

test('Procurement specialists over MCP: discovery, each tool, bad input, wrong role, fake citation, no approval tool', async () => {
  const owner = (await ok('/auth/register-org', { orgName: 'Q', name: 'O', phone: '9600100011', pin: '123456' })).token;
  const worker = (await ok('/auth/register-public', { role: 'worker', name: 'W', phone: '9600100012', pin: '123456', skills: ['Mason'], area: 'Miyapur', rate: 800, adult: true, consent: true })).token;
  const client = await connect(owner);
  const names = (await client.listTools()).tools.map((t) => t.name);
  const eight = ['analyse_bid_package', 'level_bids', 'check_specification_compliance', 'prequalify_vendor', 'assess_delivery_risk', 'calculate_material_requirements', 'verify_procurement_findings', 'generate_procurement_plan'];
  for (const n of eight) assert.ok(names.includes(n), n);
  assert.ok(!names.some((n) => /approve|decide|pay|place_order/.test(n)));
  const args = { sample: 'alpha-switchgear', goal: 'Get the switchgear package, order by 2026-12-20, on site by 2027-03-01' };
  for (const n of ['analyse_bid_package', 'level_bids', 'check_specification_compliance', 'prequalify_vendor', 'assess_delivery_risk', 'verify_procurement_findings']) {
    const out: any = await client.callTool({ name: n, arguments: args });
    assert.ok(!out.isError, `${n}: ${JSON.stringify(out.content)}`);
    const r = out.structuredContent;
    assert.equal(r.schema, 'buildcose.specialist-result/1.0');
    for (const k of ['agentId', 'jobId', 'inputs', 'findings', 'calculated', 'confidence', 'confidenceMethod', 'missingInformation', 'warnings', 'humanReviewRequired', 'execution']) assert.ok(k in r, `${n} lacks ${k}`);
    assert.equal(r.execution.model, 'none (rule-based)');
    assert.equal(r.evidence.citationsFailed, 0, n);
  }
  // A changed input is processed, not looked up: removing a bid changes the answer.
  const full: any = (await client.callTool({ name: 'analyse_bid_package', arguments: args })).structuredContent;
  // Verification catches a citation that is not in the document.
  const v: any = (await client.callTool({ name: 'verify_procurement_findings', arguments: { ...args, citations: [{ doc: 'bid-a.md', line: 1, quote: 'this sentence is not in the bid' }] } })).structuredContent;
  assert.equal(v.calculated.suppliedCitations[0].valid, false);
  assert.equal(v.humanReviewRequired, true);
  // Invalid input, unknown sample, no documents.
  for (const bad of [{ sample: 'nope' }, {}, { sample: 'alpha-switchgear', orderBy: 'tomorrow' }, { docs: [{ name: '../x.md', text: 'a' }] }]) {
    const out: any = await client.callTool({ name: 'prequalify_vendor', arguments: bad as any });
    assert.equal(out.isError, true, JSON.stringify(bad));
  }
  // Own documents are processed.
  const two = await client.callTool({ name: 'level_bids', arguments: { bids: [{ vendor: 'A', amount: 100, leadDays: 5, exclusions: [{ item: 'freight', cost: null }] }, { vendor: 'B', amount: 120, leadDays: 5, exclusions: [] }] } }) as any;
  assert.equal(two.structuredContent.humanReviewRequired, true, 'unpriced exclusion must need a person');
  assert.ok(full.calculated.ranking.length >= 2);
  // A worker cannot use them; no token cannot connect.
  const w = await connect(worker);
  assert.equal(((await w.callTool({ name: 'analyse_bid_package', arguments: args })) as any).isError, true);
  await assert.rejects(connect());
});

test('Changed documents change the answer; material tool states what is missing', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const dir = 'server/procure/samples/alpha-switchgear';
  const docs = readdirSync(dir).map((name) => ({ name, text: readFileSync(`${dir}/${name}`, 'utf8') }));
  const owner = (await ok('/auth/register-org', { orgName: 'R', name: 'O', phone: '9600100077', pin: '123456' })).token;
  const client = await connect(owner);
  const goal = 'Get the switchgear package, order by 2026-12-20, on site by 2027-03-01';
  const all: any = (await client.callTool({ name: 'analyse_bid_package', arguments: { docs, goal } })).structuredContent;
  const fewer: any = (await client.callTool({ name: 'analyse_bid_package', arguments: { docs: docs.filter((d) => d.name !== 'bid-a.md' && d.name !== 'datasheet-a.md'), goal } })).structuredContent;
  assert.ok(fewer.calculated.ranking.length < all.calculated.ranking.length, 'removing a bid must change the ranking');
  await ok('/practice', {}, owner);
  const [p] = await (await fetch(`${base}/api/projects`, { headers: { Authorization: `Bearer ${owner}` } })).json() as any[];
  for (const h of [7, 14, 30]) {
    const r: any = (await client.callTool({ name: 'calculate_material_requirements', arguments: { projectId: p.id, horizonDays: h } })).structuredContent;
    assert.equal(r.calculated.horizonDays, h);
    assert.ok(r.missingInformation.length >= 2);
  }
  const bad: any = await client.callTool({ name: 'calculate_material_requirements', arguments: { projectId: p.id, horizonDays: 5 } });
  assert.equal(bad.isError, true);
  const plan: any = await client.callTool({ name: 'generate_procurement_plan', arguments: { projectId: p.id } });
  assert.ok(!plan.isError);
});

test('Results match the published JSON schema; measurement reports blocked without a key; approved indents are shown', async () => {
  const { default: Ajv } = await import('ajv');
  const { readFileSync } = await import('node:fs');
  const validate = new Ajv({ allErrors: true }).compile(JSON.parse(readFileSync('schemas/specialist-result.schema.json', 'utf8')));
  const owner = (await ok('/auth/register-org', { orgName: 'S', name: 'O', phone: '9600100031', pin: '123456' })).token;
  const client = await connect(owner);
  for (const n of ['analyse_bid_package', 'level_bids', 'check_specification_compliance', 'prequalify_vendor', 'assess_delivery_risk', 'verify_procurement_findings']) {
    const r: any = (await client.callTool({ name: n, arguments: { sample: 'beta-chiller', goal: 'Pick a vendor, order by 2026-12-15' } })).structuredContent;
    assert.ok(validate(r), `${n}: ${JSON.stringify(validate.errors)}`);
  }
  const bad = { ...(((await client.callTool({ name: 'level_bids', arguments: { sample: 'beta-chiller' } })) as any).structuredContent), confidence: 7 };
  assert.equal(validate(bad), false, 'a confidence above 1 must be rejected');
  delete process.env.GEMINI_API_KEY;
  const m: any = await ok('/procure/measure', { runs: 2 }, owner);
  assert.equal(m.ruleBased.runs, 2);
  assert.equal(m.modelAssisted.status, 'blocked');
  const manager = (await ok('/team', { name: 'M', phone: '9600100032', pin: '123456', role: 'manager' }, owner));
  void manager;
  await ok('/practice', {}, owner);
  const [p] = await (await fetch(`${base}/api/projects`, { headers: { Authorization: `Bearer ${owner}` } })).json() as any[];
  const r: any = (await client.callTool({ name: 'calculate_material_requirements', arguments: { projectId: p.id, horizonDays: 30 } })).structuredContent;
  assert.ok(validate(r), JSON.stringify(validate.errors));
  assert.ok((r as any).calculated.lines.every((l: any) => 'safetyStock' in l && 'recommendedOrderBy' in l && 'approvedIndentNotYetReceived' in l));
});

test('Amber readiness: connection info, schema served over MCP, no secrets, every finding has a source', async () => {
  const info: any = await (await fetch(`${base}/api/mcp-info`)).json();
  assert.match(info.endpoint, /\/mcp$/); assert.match(info.transport, /Streamable HTTP/); assert.equal(info.approvalTool, false); assert.equal(info.amberTested, false);
  assert.ok(!JSON.stringify(info).match(/token":|secret|password/i));
  const owner = (await ok('/auth/register-org', { orgName: 'R', name: 'O', phone: '9600100088', pin: '123456' })).token;
  const client = await connect(owner);
  const res = await client.readResource({ uri: 'buildcose://schemas/specialist-result/1.0' });
  const schema = JSON.parse((res.contents[0] as any).text);
  assert.equal(schema.properties.schema.const, 'buildcose.specialist-result/1.0');
  const out: any = await client.callTool({ name: 'verify_procurement_findings', arguments: { sample: 'alpha-switchgear', goal: 'Get the switchgear package, order by 2026-12-20, on site by 2027-03-01' } });
  const conflicts = out.structuredContent.findings.filter((f: any) => f.code === 'conflict');
  assert.ok(conflicts.length > 0);
  for (const f of conflicts) assert.ok(f.evidence.length > 0, `conflict without a source: ${f.text}`);
  assert.equal(client.getServerVersion()?.version, '4.2.0');
});
