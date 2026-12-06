// The same agents, callable by other software. Sign-in token required. There is deliberately no approval tool.
import type { Express } from 'express';
import { McpServer } from '@modelcontextprotocol/server';
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import { z } from 'zod';
import { readFileSync } from 'node:fs';
import type { Db } from '../db.ts';
import { userOf, allow, own, STAFF, type Ctx } from '../core.ts';
import { books } from '../accounts.ts';
import { workforceSearch } from '../rozgar.ts';
import { describeAgents } from './checks.ts';
import { projectPlan } from '../procure/plan.ts';
import { registerProcurementTools } from '../procure/tools.ts';
import { startJob, getJob, listJobs, resumeJob, levelOnly } from './orchestrator.ts';

const reply = (data: object) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }], structuredContent: data as Record<string, unknown> });

export function buildMcp(c: Ctx) {
  const server = new McpServer({ name: 'ramyos-buildcose', version: '4.2.0' });
  const tool = (name: string, description: string, shape: z.ZodRawShape, fn: (a: any) => Promise<object> | object) =>
    server.registerTool(name, { description, inputSchema: z.object(shape) }, async (a: any) => {
      try { const out = await fn(a); c.db.flush(); return reply(out); }
      catch (e: any) { return { ...reply({ error: e.message, needsHuman: true }), isError: true }; }
    });
  tool('list_agents', 'The specialist agents and what each one does.', {}, () => ({ agents: describeAgents() }));
  tool('list_projects', 'Projects of the signed-in organisation.', {}, () => ({
    projects: STAFF.includes(c.user.role) ? c.db.list('project', c.user.org).map((p) => ({ id: p.id, name: p.name })) : [] }));
  tool('project_summary', 'Dates, schedule progress and open items of one project.', { projectId: z.string() }, (a) => {
    allow(c.user, ...(STAFF as any));
    const p = own(c, 'project', a.projectId), of = (k: string) => c.db.list(k, c.user.org).filter((x) => x.projectId === p.id);
    return { name: p.name, site: p.site, start: p.start, end: p.end, activities: of('r_task').map((t) => ({ name: t.name, progress: t.progress, end: t.end })),
      openQueries: of('r_rfi').filter((x) => x.status === 'open').length, openOrders: of('r_po').filter((x) => x.status === 'issued').length };
  });
  tool('boq_lines', 'Bill of quantities of one project.', { projectId: z.string() }, (a) => {
    allow(c.user, ...(STAFF as any));
    const p = own(c, 'project', a.projectId);
    return { lines: c.db.list('boq', c.user.org).filter((x) => x.projectId === p.id).map((x) => ({ section: x.section, item: x.item, unit: x.unit, quantity: x.qty, rate: x.rate })) };
  });
  tool('project_costs', 'Contract value, budget, costs and what is missing, for one project. Owner, manager, accountant or auditor only.', { projectId: z.string() }, (a) => {
    allow(c.user, 'owner', 'manager', 'accountant', 'auditor');
    return { position: books(c, a.projectId).position[0] };
  });
  tool('workforce_search', 'Workers who consented to be listed. Same rules as the search screen; no phone numbers or addresses.',
    { skills: z.string().optional(), city: z.string().optional(), on: z.string().optional(), maxWage: z.number().optional() },
    (a) => ({ workers: workforceSearch(c, { skills: a.skills, city: a.city, on: a.on, max: a.maxWage }) }));
  tool('start_job', 'Give a construction job in plain English. Returns findings with sources and confidence, and actions waiting for a person to approve.',
    { goal: z.string().max(500), projectId: z.string().optional() }, (a) => startJob(c, a));
  tool('run_agent', 'Run one specialist agent.', { agentId: z.number().int(), projectId: z.string().optional(), instruction: z.string().max(500).optional() },
    (a) => startJob(c, { agents: [a.agentId], projectId: a.projectId, goal: a.instruction }));
  tool('get_job', 'State, log and proposed actions of a job.', { jobId: z.string() }, (a) => getJob(c, a.jobId));
  tool('list_jobs', 'Recent jobs.', {}, () => ({ jobs: listJobs(c) }));
  tool('resume_job', 'Continue a paused or failed job, or check the records again. Actions are never repeated.', { jobId: z.string(), recheck: z.boolean().optional() }, (a) => resumeJob(c, a.jobId, a.recheck));
  tool('procurement_plan', 'Material need, stock, levelled quotations, vendor checks, delivery risk, workforce and verification checks for one project. Read only; ordering needs a person in the web screen.',
    { projectId: z.string() }, (a) => projectPlan(c, a.projectId));
  tool('generate_procurement_plan', 'Material need, stock, levelled quotations, vendor checks, delivery risk, workforce and verification checks for one project (same as procurement_plan). Read only.', { projectId: z.string() }, (a) => projectPlan(c, a.projectId));
  registerProcurementTools(tool, c);
  // The output schema is published through MCP itself, so a client can read it without the repository.
  server.registerResource('specialist-result-schema', 'buildcose://schemas/specialist-result/1.0',
    { title: 'Specialist result schema (JSON Schema draft-07)', description: 'Shape of every procurement specialist result.', mimeType: 'application/schema+json' },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'application/schema+json', text: readFileSync(new URL('../../schemas/specialist-result.schema.json', import.meta.url), 'utf8') }] }));
  return server;
}

export function mountMcp(app: Express, db: Db) {
  app.post('/mcp', async (req, res) => {
    let c: Ctx;
    try { c = { db, user: userOf(db, req) }; }
    catch { res.status(401).json({ error: 'Send your sign-in token as "Authorization: Bearer <token>"' }); return; }
    const server = buildMcp(c);
    const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => { void transport.close(); void server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  // Connection facts for a technical team. Contains no secret and no data.
  app.get('/api/mcp-info', (req, res) => {
    const base = `${req.protocol}://${req.get('host')}`;
    res.json({ server: 'ramyos-buildcose', version: '4.2.0', endpoint: `${base}/mcp`, transport: 'MCP Streamable HTTP, stateless, JSON-RPC over POST',
      authentication: 'Authorization: Bearer <sign-in token>, from POST /api/auth/login (phone + PIN). Tokens last 12 hours. Roles: owner, manager, engineer for procurement tools.',
      outputSchema: 'buildcose://schemas/specialist-result/1.0 (MCP resource) and schemas/specialist-result.schema.json',
      approvalTool: false, amberTested: false, note: 'Direct Amber integration has not yet been performed.' });
  });
  app.all('/mcp', (_req, res) => { res.status(405).json({ error: 'Use POST' }); });
}
