// The same agents, callable by other software. Sign-in token required. There is deliberately no approval tool.
import type { Express } from 'express';
import { McpServer } from '@modelcontextprotocol/server';
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import { z } from 'zod';
import type { Db } from '../db.ts';
import { userOf, STAFF, type Ctx } from '../core.ts';
import { describeAgents } from './checks.ts';
import { projectPlan } from '../procure/plan.ts';
import { startJob, getJob, listJobs, resumeJob, levelOnly } from './orchestrator.ts';

const reply = (data: object) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }], structuredContent: data as Record<string, unknown> });

export function buildMcp(c: Ctx) {
  const server = new McpServer({ name: 'ramyos-buildcose', version: '3.0.0' });
  const tool = (name: string, description: string, shape: z.ZodRawShape, fn: (a: any) => Promise<object> | object) =>
    server.registerTool(name, { description, inputSchema: z.object(shape) }, async (a: any) => {
      try { const out = await fn(a); c.db.flush(); return reply(out); }
      catch (e: any) { return { ...reply({ error: e.message, needsHuman: true }), isError: true }; }
    });
  tool('list_agents', 'The specialist agents and what each one does.', {}, () => ({ agents: describeAgents() }));
  tool('list_projects', 'Projects of the signed-in organisation.', {}, () => ({
    projects: STAFF.includes(c.user.role) ? c.db.list('project', c.user.org).map((p) => ({ id: p.id, name: p.name })) : [] }));
  tool('start_job', 'Give a construction job in plain English. Returns findings with sources and confidence, and actions waiting for a person to approve.',
    { goal: z.string().max(500), projectId: z.string().optional() }, (a) => startJob(c, a));
  tool('run_agent', 'Run one specialist agent.', { agentId: z.number().int(), projectId: z.string().optional(), instruction: z.string().max(500).optional() },
    (a) => startJob(c, { agents: [a.agentId], projectId: a.projectId, goal: a.instruction }));
  tool('get_job', 'State, log and proposed actions of a job.', { jobId: z.string() }, (a) => getJob(c, a.jobId));
  tool('list_jobs', 'Recent jobs.', {}, () => ({ jobs: listJobs(c) }));
  tool('resume_job', 'Continue a paused or failed job, or check the records again. Actions are never repeated.', { jobId: z.string(), recheck: z.boolean().optional() }, (a) => resumeJob(c, a.jobId, a.recheck));
  tool('procurement_plan', 'Material need, stock, levelled quotations, vendor checks, delivery risk, workforce and verification checks for one project. Read only; ordering needs a person in the web screen.',
    { projectId: z.string() }, (a) => projectPlan(c, a.projectId));
  tool('level_bids', 'Compare bids like for like by adding the cost of what each leaves out.',
    { bids: z.array(z.object({ vendor: z.string(), amount: z.number(), leadDays: z.number(), exclusions: z.array(z.object({ item: z.string(), cost: z.number().nullable() })).default([]) })).min(2).max(20) },
    (a) => levelOnly(a.bids));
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
  app.all('/mcp', (_req, res) => { res.status(405).json({ error: 'Use POST' }); });
}
