// Document-based procurement: reads bid files with four specialists, cites file and line, and asks before drafting anything final.
import type { Router } from 'express';
import type { Db } from '../db.ts';
import { route, later, own, allow, audit, bad, type Ctx } from '../core.ts';
import { listSampleProjects, loadProject, type Doc } from './docs.ts';
import { projectPlan, draftOrder } from './plan.ts';
import { createJob, run, load, updateDocument, decide, publicJob } from './conductor.ts';

const mine = (c: Ctx, id: string) => { own(c, 'procureJob', id); return load(id); };

export function procureRoutes(db: Db, router: Router) {
  const r = route(db, router);
  const USERS = ['owner', 'manager', 'engineer'] as const;
  r.get('/procure/plan/:pid', (c, req) => projectPlan(c, String(req.params.pid)));
  r.post('/procure/plan/order', (c, req) => draftOrder(c, req.body));
  r.get('/procure/samples', (c) => { allow(c.user, ...USERS); return listSampleProjects(); });
  r.get('/procure/jobs', (c) => { allow(c.user, ...USERS); return db.list('procureJob', c.user.org).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20); });
  r.get('/procure/job/:id', (c, req) => { allow(c.user, ...USERS); return publicJob(mine(c, String(req.params.id))); });
  router.post('/procure/start', later(db, async (c, req) => {
    allow(c.user, ...USERS);
    let docs: Doc[] = req.body.docs;
    try { if (req.body.sample) docs = loadProject(String(req.body.sample)); } catch (e: any) { bad(e.message); }
    let job;
    try { job = createJob(req.body.goal, docs); } catch (e: any) { bad(e.message); }
    db.put('procureJob', { id: job!.id, org: c.user.org, goal: job!.goalText, at: new Date().toISOString() } as any);
    audit(db, c.user, 'procure.started', job!.id, null, { goal: job!.goalText });
    return publicJob(await run(job!.id));
  }));
  router.post('/procure/document', later(db, async (c, req) => {
    allow(c.user, ...USERS);
    mine(c, String(req.body.id));
    try { return publicJob(await updateDocument(String(req.body.id), { name: String(req.body.name), text: String(req.body.text) })); }
    catch (e: any) { return bad(e.message); }
  }));
  router.post('/procure/measure', later(db, async (c, req) => {
    allow(c.user, 'owner');
    const runs = Math.min(5, Math.max(1, Math.floor(Number(req.body.runs) || 3)));
    audit(db, c.user, 'procure.measured', 'sample', null, { runs });
    return measureRuns(runs);
  }));
  r.post('/procure/decide', (c, req) => {
    allow(c.user, 'owner', 'manager');
    mine(c, String(req.body.id));
    const job = decide(String(req.body.id), String(req.body.actionId), req.body.approve === true, c.user.name);
    audit(db, c.user, 'procure.decided', String(req.body.actionId), null, { approve: req.body.approve === true });
    return publicJob(job);
  });
}

/** Measures the sample package rule-based and, when GEMINI_API_KEY is set, model-assisted. Owner only. Never invents a figure: no key means "blocked". */
export async function measureRuns(runs: number) {
  const { SPECIALISTS } = await import('./specialists.ts');
  const { readGoal } = await import('./specialists.ts');
  const { verifyAndDecide } = await import('./verify.ts');
  const { gemini, MODEL, newUsage, costUsd } = await import('./llm.ts');
  const { loadProject } = await import('./docs.ts');
  const docs = loadProject('alpha-switchgear');
  const goal = 'Get the switchgear package, order by 2026-12-20, on site by 2027-03-01';
  const one = async (useModel: boolean) => {
    const raw = useModel ? gemini() : undefined;
    let modelMs = 0;
    const generate = raw && (async (p: string) => { const t = Date.now(); try { return await raw(p); } finally { modelMs += Date.now() - t; } });
    const ctx = { docs, goal: readGoal(goal, docs), generate, usage: newUsage(), notes: [] as string[] };
    const t = Date.now();
    const outputs: Record<string, any> = {};
    for (const s of SPECIALISTS) outputs[s.produces] = await s.run(ctx);
    const { decision } = verifyAndDecide(ctx, outputs);
    return { endToEndMs: Date.now() - t, modelMs, inputTokens: ctx.usage.inputTokens, outputTokens: ctx.usage.outputTokens, modelCalls: ctx.usage.calls, rejectedModelAnswers: ctx.usage.rejected, costUsd: costUsd(ctx.usage), recommended: decision.recommended, notes: ctx.notes };
  };
  const summary = (xs: number[], dp = 0) => (xs.length ? { min: Math.min(...xs), max: Math.max(...xs), mean: Math.round(10 ** dp * xs.reduce((a, b) => a + b, 0) / xs.length) / 10 ** dp } : null);
  const rule: Awaited<ReturnType<typeof one>>[] = [], model: typeof rule = [];
  for (let i = 0; i < runs; i++) rule.push(await one(false));
  const keyed = !!process.env.GEMINI_API_KEY;
  if (keyed) for (let i = 0; i < runs; i++) model.push(await one(true));
  return {
    package: 'alpha-switchgear (fictional)', runs,
    ruleBased: { model: 'none', runs: rule.length, endToEndMs: summary(rule.map((r) => r.endToEndMs)), costUsd: 0, recommended: [...new Set(rule.map((r) => r.recommended))] },
    modelAssisted: keyed && model.every((r) => r.modelCalls === 0)
      ? { status: 'failed', model: MODEL, reason: 'A key is set but no model call succeeded, so there is no model time or cost to report. Check the key and the model name.', notes: [...new Set(model.flatMap((r) => r.notes))].map((n) => String(n).slice(0, 200)) }
      : keyed ? { status: 'measured', model: MODEL, runs: model.length, endToEndMs: summary(model.map((r) => r.endToEndMs)), modelResponseMs: summary(model.map((r) => r.modelMs)), inputTokens: summary(model.map((r) => r.inputTokens)), outputTokens: summary(model.map((r) => r.outputTokens)),
      costUsd: summary(model.map((r) => r.costUsd), 6), modelCalls: summary(model.map((r) => r.modelCalls)), rejectedModelAnswers: summary(model.map((r) => r.rejectedModelAnswers)), recommended: [...new Set(model.map((r) => r.recommended))], notes: [...new Set(model.flatMap((r) => r.notes))],
      priceBasis: `Estimated at USD ${process.env.GEMINI_PRICE_IN || 1.5} per million input tokens and ${process.env.GEMINI_PRICE_OUT || 9} per million output tokens. These are configurable defaults, not a verified price list: check the provider's pricing page and set GEMINI_PRICE_IN / GEMINI_PRICE_OUT.` }
      : { status: 'blocked', reason: 'GEMINI_API_KEY is not set on the server, so no model-assisted run was made.' },
    measuredAt: new Date().toISOString(),
  };
}
