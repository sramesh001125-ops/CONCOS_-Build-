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
  r.post('/procure/decide', (c, req) => {
    allow(c.user, 'owner', 'manager');
    mine(c, String(req.body.id));
    const job = decide(String(req.body.id), String(req.body.actionId), req.body.approve === true, c.user.name);
    audit(db, c.user, 'procure.decided', String(req.body.actionId), null, { approve: req.body.approve === true });
    return publicJob(job);
  });
}
