// Verifies BuildCOSE's MCP server with an independent client: the official MCP SDK client over real HTTP,
// and (with --inspector) the official MCP Inspector in command-line mode. Writes docs/mcp-verification/.
// This is NOT Amber. Amber has not connected. Run: node --import tsx scripts/mcp-verify.ts [--inspector]
import { writeFileSync, readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileP = promisify(execFile); // async: the server runs in this process and must stay free to answer
import Ajv from 'ajv';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { openDb } from '../server/db.ts';
import { createApp } from '../server/app.ts';

const OUT = 'docs/mcp-verification';
const withInspector = process.argv.includes('--inspector');
const server: any = createApp(await openDb(null)).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
const post = async (p: string, body: unknown, token?: string) => {
  const r = await fetch(`${base}/api${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() as any };
};
const connect = async (token?: string) => {
  const c = new Client({ name: 'buildcose-mcp-verify', version: '1.0.0' });
  await c.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: token ? { Authorization: `Bearer ${token}` } : {} } }));
  return c;
};
const checks: { n: string; ok: boolean; detail: string }[] = [];
const check = (n: string, ok: boolean, detail = '') => { checks.push({ n, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${detail ? ' - ' + detail : ''}`); };

const owner = (await post('/auth/register-org', { orgName: 'Verification Builders', name: 'Owner', phone: '9600200001', pin: '123456' })).body.token;
const worker = (await post('/auth/register-public', { role: 'worker', name: 'W', phone: '9600200002', pin: '123456', skills: ['Mason'], area: 'Miyapur', rate: 800, adult: true, consent: true })).body.token;
const projectId = (await post('/projects', { name: 'Verification House', client: 'C', site: 'Miyapur', start: '2026-12-01', end: '2027-03-01', value: 500000, template: 'Residential' }, owner)).body.id;
const info = await (await fetch(`${base}/api/mcp-info`)).json() as any;

// 1-3. Connection, protocol and authentication
const client = await connect(owner);
const serverInfo = client.getServerVersion(), caps = client.getServerCapabilities();
check('Initialize handshake over Streamable HTTP', !!serverInfo, JSON.stringify(serverInfo));
let refused = false; try { await connect(); } catch { refused = true; }
check('No token is refused', refused);
const wc = await connect(worker);
const wr: any = await wc.callTool({ name: 'analyse_bid_package', arguments: { sample: 'alpha-switchgear' } });
check('A worker account cannot call a procurement tool', wr.isError === true);

// 4-5. Discovery with input schemas, and the output schema as a resource
const tools = (await client.listTools()).tools;
const eight = ['analyse_bid_package', 'level_bids', 'check_specification_compliance', 'prequalify_vendor', 'assess_delivery_risk', 'calculate_material_requirements', 'verify_procurement_findings', 'generate_procurement_plan'];
check('All eight specialist tools are listed', eight.every((n) => tools.some((t) => t.name === n)), `${tools.length} tools in total`);
check('Every tool publishes an input schema', tools.every((t) => t.inputSchema && (t.inputSchema as any).type === 'object'));
check('No tool approves, pays or orders', !tools.some((t) => /approve|decide|pay|place_order/.test(t.name)));
const resources = (await client.listResources()).resources;
const schemaText = (await client.readResource({ uri: 'buildcose://schemas/specialist-result/1.0' })).contents[0] as any;
const schemaFile = readFileSync('schemas/specialist-result.schema.json', 'utf8');
check('Output schema is served as an MCP resource and matches the file', resources.some((r) => r.uri === 'buildcose://schemas/specialist-result/1.0') && schemaText.text === schemaFile);
const validate = new Ajv({ allErrors: true }).compile(JSON.parse(schemaText.text)); // validated by the client, independently of the server

// 6-8. Invocation, schema validation, sources, confidence, human-review flag
const goal = 'Get the switchgear package, order by 2026-12-20, on site by 2027-03-01';
const calls: [string, Record<string, unknown>][] = [
  ['analyse_bid_package', { sample: 'alpha-switchgear', goal }], ['level_bids', { sample: 'alpha-switchgear', goal }], ['check_specification_compliance', { sample: 'alpha-switchgear', goal }],
  ['prequalify_vendor', { sample: 'alpha-switchgear', goal }], ['assess_delivery_risk', { sample: 'alpha-switchgear', goal }], ['verify_procurement_findings', { sample: 'alpha-switchgear', goal }],
  ['analyse_bid_package', { sample: 'beta-chiller', goal: 'Chiller package' }],
  ['calculate_material_requirements', { projectId, horizonDays: 7 }], ['calculate_material_requirements', { projectId, horizonDays: 14 }], ['calculate_material_requirements', { projectId, horizonDays: 30 }],
];
const transcript: any[] = [];
for (const [name, args] of calls) {
  const t0 = Date.now(); const out: any = await client.callTool({ name, arguments: args }); const ms = Date.now() - t0;
  const r = out.structuredContent;
  const valid = !out.isError && validate(r);
  const label = `${name} ${JSON.stringify(args).slice(0, 60)}`;
  check(`${label}: returns a result that validates against the published schema`, !!valid, valid ? `${ms} ms, confidence ${r.confidence}, humanReviewRequired ${r.humanReviewRequired}` : JSON.stringify(validate.errors ?? out.content).slice(0, 300));
  if (valid) check(`${label}: sources opened and none failed`, r.evidence.citationsFailed === 0 && r.findings.every((f: any) => f.evidence.length > 0 || f.severity === 'info'), `${r.evidence.citationsChecked} citations checked`);
  transcript.push({ call: { tool: name, arguments: args }, roundTripMs: ms, isError: !!out.isError, result: r });
}
const plan: any = await client.callTool({ name: 'generate_procurement_plan', arguments: { projectId } });
check('generate_procurement_plan returns a plan', !plan.isError, Object.keys(plan.structuredContent ?? {}).join(', '));
transcript.push({ call: { tool: 'generate_procurement_plan', arguments: { projectId } }, isError: !!plan.isError, result: plan.structuredContent });
const bad: any = await client.callTool({ name: 'calculate_material_requirements', arguments: { projectId, horizonDays: 5 } });
check('Invalid input (horizonDays 5) is rejected, not guessed', bad.isError === true);
const fake: any = await client.callTool({ name: 'verify_procurement_findings', arguments: { sample: 'alpha-switchgear', citations: [{ doc: 'bid-a.md', line: 1, quote: 'this sentence is not in the bid' }] } });
check('A fabricated citation is caught by verification', fake.structuredContent?.calculated?.suppliedCitations?.[0]?.valid === false);

// Optional: the official MCP Inspector (CLI mode) against the same server
let inspector: any = null;
if (withInspector) {
  const run = async (method: string, extra: string[] = []) => {
    try { return { ok: true, out: (await execFileP('npx', ['--yes', '@modelcontextprotocol/inspector', '--cli', `${base}/mcp`, '--transport', 'http', '--header', `Authorization: Bearer ${owner}`, '--method', method, ...extra], { encoding: 'utf8', timeout: 120000, maxBuffer: 20e6 })).stdout }; }
    catch (e: any) { return { ok: false, out: String(e.stdout ?? '') + String(e.stderr ?? e.message) }; }
  };
  const list = await run('tools/list');
  const call = await run('tools/call', ['--tool-name', 'assess_delivery_risk', '--tool-arg', 'sample=alpha-switchgear']);
  let listed = false; try { listed = eight.every((n) => JSON.parse(list.out).tools.some((t: any) => t.name === n)); } catch { /* reported below */ }
  let called = false; try { called = !!validate(JSON.parse(call.out).structuredContent); } catch { /* reported below */ }
  check('MCP Inspector (CLI) lists all eight tools', list.ok && listed, list.ok ? '' : list.out.slice(0, 200));
  check('MCP Inspector (CLI) calls assess_delivery_risk and the result validates', call.ok && called, call.ok ? '' : call.out.slice(0, 200));
  inspector = { listToolsOutputChars: list.out.length, callOutputChars: call.out.length, list: list.ok, call: call.ok };
  writeFileSync(`${OUT}/inspector-tools-list.json`, list.out); writeFileSync(`${OUT}/inspector-call-assess_delivery_risk.json`, call.out);
}

const sdk = JSON.parse(readFileSync('node_modules/@modelcontextprotocol/client/package.json', 'utf8')).version;
const failed = checks.filter((c) => !c.ok).length;
const run = { ranAt: new Date().toISOString(), client: `@modelcontextprotocol/client ${sdk} (official MCP TypeScript SDK)`, inspector: withInspector ? '@modelcontextprotocol/inspector, CLI mode' : 'not run', amberTested: false,
  statement: 'BuildCOSE is designed for Amber interoperability through MCP. External MCP client testing is documented separately. Direct Amber integration has not yet been performed.',
  server: serverInfo, capabilities: caps, connectionInfo: info, passed: checks.length - failed, failed, checks, tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })), inspectorSummary: inspector };
writeFileSync(`${OUT}/verification-run.json`, JSON.stringify(run, null, 2));
writeFileSync(`${OUT}/tool-call-transcript.json`, JSON.stringify(transcript, null, 2));
writeFileSync(`${OUT}/verification-report.md`, `# BuildCOSE MCP verification (version 4.2)

Run: ${run.ranAt}
Client: ${run.client}${withInspector ? '\nAlso: official MCP Inspector, CLI mode' : ''}
Server: ${JSON.stringify(serverInfo)} at \`${base}/mcp\` (a local server started by this script, port changes each run)

**${run.passed} checks passed, ${failed} failed.** Amber was not used. ${run.statement}

| Result | Check | Detail |
|---|---|---|
${checks.map((c) => `| ${c.ok ? 'PASS' : 'FAIL'} | ${c.n.replace(/\|/g, '/')} | ${c.detail.replace(/\|/g, '/').slice(0, 160)} |`).join('\n')}

Files: verification-run.json (all checks, tool list with input schemas), tool-call-transcript.json (every call and its full result).
Re-run: \`node --import tsx scripts/mcp-verify.ts --inspector\`
`);
server.closeAllConnections(); server.close();
console.log(`\n${run.passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
