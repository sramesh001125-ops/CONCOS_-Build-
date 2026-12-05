// The conductor: plans from the specialists' declared inputs, delegates, checks, and holds the job
// on disk so it survives a restart and never repeats a finished step or an action.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDocs, kindOf, sha, type Doc } from './docs.ts';
import { costUsd, gemini, MODEL, newUsage, type Generate, type Usage } from './llm.ts';
import { readBids, readGoal, SPECIALISTS, type Context, type Goal, type Specialist, type SpecialistOutput } from './specialists.ts';
import { verifyAndDecide, type Decision, type Verification } from './verify.ts';

export const JOBS_DIR = () => process.env.JOBS_DIR || fileURLToPath(new URL('../../data/procure-jobs', import.meta.url));

export interface PlanStep { specialist: string; title: string; takes: string[]; produces: string; why: string; blocked?: string }
export interface StepState { status: 'done' | 'failed' | 'pending'; inputHash?: string; output?: SpecialistOutput; attempts: number; ms?: number; error?: string }
export interface Action {
  id: string; type: 'clarification_request' | 'award_recommendation'; vendor: string; title: string; body: string;
  status: 'awaiting_approval' | 'approved' | 'rejected' | 'superseded'; decidedBy?: string; decidedAt?: string; file?: string;
}
export interface Job {
  id: string; goalText: string; goal: Goal; docs: Doc[];
  status: 'running' | 'paused' | 'awaiting_approval' | 'needs_human' | 'done';
  plan: PlanStep[]; steps: Record<string, StepState>;
  verification?: Verification; decision?: Decision; questions: string[]; actions: Action[];
  log: { at: string; actor: string; event: string; detail?: string }[];
  usage: Usage; model: string; msTotal: number; costUsd: number; createdAt: string; updatedAt: string;
}

const now = () => new Date().toISOString();
const jobDir = (id: string) => {
  if (!/^job_[a-f0-9]{12}$/.test(id)) throw new Error('Unknown job id');
  return join(JOBS_DIR(), id);
};

export function save(job: Job) {
  const dir = jobDir(job.id);
  mkdirSync(dir, { recursive: true });
  job.updatedAt = now();
  const tmp = join(dir, 'state.tmp');
  writeFileSync(tmp, JSON.stringify(job, null, 1));
  renameSync(tmp, join(dir, 'state.json'));
}

export function load(id: string): Job {
  const file = join(jobDir(id), 'state.json');
  if (!existsSync(file)) throw new Error('Unknown job id');
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function listJobs() {
  if (!existsSync(JOBS_DIR())) return [];
  return readdirSync(JOBS_DIR()).filter((n) => /^job_[a-f0-9]{12}$/.test(n)).map((id) => load(id))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((j) => ({ id: j.id, goal: j.goalText, status: j.status, recommended: j.decision?.recommended ?? null, updatedAt: j.updatedAt }));
}

const logTo = (job: Job, actor: string, event: string, detail?: string) => job.log.push({ at: now(), actor, event, detail });

/** Order specialists by their declared inputs. A step whose documents are missing is marked blocked. */
export function makePlan(docs: Doc[]): PlanStep[] {
  const have = new Set(docs.map((d) => kindOf(d.name)));
  const essential: Record<string, string[]> = { vendor_prequalification: ['bid', 'vendors'], bid_leveling: ['bid', 'scope'], technical_compliance: ['bid', 'spec', 'datasheet'], delivery_risk: ['bid', 'project'] };
  return SPECIALISTS.map((s: Specialist) => {
    const missing = essential[s.id].filter((k) => !have.has(k as never));
    return {
      specialist: s.id, title: s.title, takes: s.consumes, produces: s.produces,
      why: `The goal needs "${s.produces}" before an award can be recommended; ${s.title.toLowerCase()} returns it.`,
      blocked: missing.length ? `Missing document(s): ${missing.join(', ')}` : undefined,
    };
  });
}

export interface RunOptions { generate?: Generate; stopAfter?: number; failOnce?: string }

/** Runs (or resumes) a job. Finished steps with unchanged inputs are reused, never redone. */
export async function run(id: string, opts: RunOptions = {}): Promise<Job> {
  const job = load(id);
  const started = Date.now();
  const ctx: Context = { docs: job.docs, goal: job.goal, generate: opts.generate ?? gemini(), usage: job.usage, notes: [] };
  job.status = 'running';
  job.plan = makePlan(job.docs);
  let ran = 0;
  let failOnce = opts.failOnce;
  const outputs: Record<string, SpecialistOutput> = {};

  for (const step of job.plan) {
    const spec = SPECIALISTS.find((s) => s.id === step.specialist)!;
    if (step.blocked) {
      logTo(job, 'conductor', 'step blocked', `${spec.id}: ${step.blocked}`);
      job.steps[spec.id] = { status: 'pending', attempts: 0, error: step.blocked };
      continue;
    }
    const inputHash = sha(spec.version, job.goal, job.docs.filter((d) => [...spec.consumes, 'policy', 'project'].includes(kindOf(d.name))), !!ctx.generate);
    const prev = job.steps[spec.id];
    if (prev?.status === 'done' && prev.inputHash === inputHash) {
      outputs[spec.produces] = prev.output!;
      logTo(job, 'conductor', 'reused saved result', `${spec.id} (inputs unchanged)`);
      continue;
    }
    if (opts.stopAfter !== undefined && ran >= opts.stopAfter) {
      job.status = 'paused';
      logTo(job, 'conductor', 'paused', `stopped before ${spec.id}`);
      job.msTotal += Date.now() - started;
      save(job);
      return job;
    }
    const state: StepState = { status: 'pending', attempts: 0 };
    job.steps[spec.id] = state;
    const t = Date.now();
    while (state.attempts < 3 && state.status !== 'done') {
      state.attempts++;
      logTo(job, 'conductor', 'called specialist', `${spec.id}, attempt ${state.attempts}`);
      try {
        if (failOnce === spec.id) { failOnce = undefined; throw new Error('simulated tool failure'); }
        const out = await spec.run(ctx);
        Object.assign(state, { status: 'done', inputHash, output: out, error: undefined, ms: Date.now() - t });
        outputs[spec.produces] = out;
        logTo(job, spec.id, 'returned', `${out.status}, confidence ${out.confidence}, ${out.findings.length} finding(s)`);
      } catch (e) {
        state.error = (e as Error).message;
        logTo(job, spec.id, 'failed', state.error);
        if (state.attempts >= 3) state.status = 'failed';
      }
    }
    for (const note of ctx.notes.splice(0)) logTo(job, spec.id, 'note', note);
    ran++;
    save(job);
  }

  const { bids } = await readBids(ctx);
  const questions = new Set<string>();
  for (const s of job.plan) {
    if (s.blocked) questions.add(`${s.title}: ${s.blocked}`);
    else if (job.steps[s.specialist]?.status === 'failed') questions.add(`${s.title} failed three times: ${job.steps[s.specialist].error}`);
  }
  Object.values(outputs).forEach((o) => o.handoff.forEach((h) => questions.add(h)));
  if (!bids.length) questions.add('No bid could be read. Add bid documents named bid-….md');
  if (!job.goal.orderBy) questions.add('When will the order be placed? (say "order by YYYY-MM-DD")');

  const complete = ['prequalification', 'leveling', 'compliance', 'delivery'].every((k) => outputs[k]);
  const { verification, decision } = verifyAndDecide(ctx, outputs);
  if (!complete) { decision.recommended = null; decision.confidence = 0; decision.needsHumanReview = true; decision.why = ['Not every specialist could run, so no award is recommended.']; }
  job.verification = verification;
  job.decision = decision;
  job.questions = [...questions];
  logTo(job, 'verification', 'checked', `${verification.citationsChecked} citations (${verification.citationsFailed.length} failed), ${verification.recomputed} prices recomputed, ${verification.conflicts.length} conflict(s)`);
  logTo(job, 'conductor', 'decision drafted', `${decision.recommended ?? 'no award'}, confidence ${decision.confidence}`);

  proposeActions(job, outputs);
  job.costUsd = costUsd(job.usage);
  job.msTotal += Date.now() - started;
  job.status = job.actions.some((a) => a.status === 'awaiting_approval') ? 'awaiting_approval' : !complete || !decision.recommended ? 'needs_human' : 'done';
  save(job);
  return job;
}

/** Drafts outgoing messages. Each has an id made from its content, so it can never be created or sent twice. */
function proposeActions(job: Job, outputs: Record<string, SpecialistOutput>) {
  const proposed: Action[] = [];
  const add = (type: Action['type'], vendor: string, title: string, body: string) =>
    proposed.push({ id: `act_${sha(type, vendor, body)}`, type, vendor, title, body, status: 'awaiting_approval' });

  for (const r of job.decision!.ranking) {
    // Ask only vendors still in the running, or who could become eligible by answering.
    const points = Object.values(outputs).flatMap((o) => o.findings.filter((f) => f.vendor === r.vendor && ['silent_scope', 'missing', 'unclear', 'arithmetic_mismatch', 'validity_short', 'validity_unknown', 'condition', 'lead_time_conflict', 'lead_time_unknown', 'price_unreadable'].includes(f.code)));
    const hardFail = r.prequalification === 'fail' || r.deviations > 0;
    if (!points.length || hardFail) continue;
    add('clarification_request', r.vendor, `Ask ${r.vendor} to clarify ${points.length} point(s)`,
      [`To: ${r.vendor}`, `Subject: Clarifications on your bid${job.goal.package ? ` for ${job.goal.package}` : ''}`, '', 'Please confirm the following:', ...points.map((f, i) => `${i + 1}. ${f.text}${f.evidence[0] ? ` [${f.evidence[0].doc} line ${f.evidence[0].line}]` : ''}`), '', 'Thank you.'].join('\n'));
  }
  const d = job.decision!;
  if (d.recommended) {
    const top = d.ranking.find((r) => r.vendor === d.recommended)!;
    add('award_recommendation', top.vendor, `Recommend award to ${top.vendor}`,
      [`Award recommendation${job.goal.package ? `: ${job.goal.package}` : ''}`, `Vendor: ${top.vendor}`, `Quoted: ${job.goal.currency ?? ''} ${top.quoted}`, `Levelled: ${job.goal.currency ?? ''} ${top.levelled}`, `Latest arrival: ${top.latestArrival ?? 'not established'}`, `Confidence: ${d.confidence}`, '', ...d.why].join('\n'));
  }
  const ids = new Set(proposed.map((a) => a.id));
  for (const a of job.actions) {
    if (ids.has(a.id) && a.status === 'superseded') { a.status = 'awaiting_approval'; logTo(job, 'conductor', 'action restored', a.title); }
    else if (!ids.has(a.id) && a.status === 'awaiting_approval') { a.status = 'superseded'; logTo(job, 'conductor', 'action superseded', a.title); }
    else if (!ids.has(a.id) && a.status === 'approved' && a.type === 'award_recommendation')
      job.questions.push(`An award to ${a.vendor} was already approved, but newer information changes the recommendation. Review it.`);
  }
  for (const a of proposed)
    if (!job.actions.some((x) => x.id === a.id)) { job.actions.push(a); logTo(job, 'conductor', 'approval requested', a.title); }
}

export function createJob(goalText: string, docs: Doc[]): Job {
  const goal = String(goalText ?? '').trim();
  if (goal.length < 5 || goal.length > 1000) throw new Error('Describe the job in 5 to 1000 characters');
  const clean = checkDocs(docs);
  const job: Job = {
    id: `job_${randomBytes(6).toString('hex')}`, goalText: goal, goal: readGoal(goal, clean), docs: clean,
    status: 'running', plan: makePlan(clean), steps: {}, questions: [], actions: [], log: [],
    usage: newUsage(), model: process.env.GEMINI_API_KEY ? MODEL : 'none (rule-based reading only)',
    msTotal: 0, costUsd: 0, createdAt: now(), updatedAt: now(),
  };
  logTo(job, 'human', 'gave goal', goal);
  logTo(job, 'conductor', 'planned', job.plan.map((s) => s.specialist).join(' → ') + ' → verification → human approval');
  save(job);
  return job;
}

/** Replace or add a document (a revised bid, a late reply). Only the affected steps run again. */
export async function updateDocument(id: string, doc: Doc, opts: RunOptions = {}) {
  const job = load(id);
  const [clean] = checkDocs([doc]);
  const i = job.docs.findIndex((d) => d.name === clean.name);
  if (i >= 0 && job.docs[i].text === clean.text) return job;
  if (i >= 0) job.docs[i] = clean; else job.docs.push(clean);
  checkDocs(job.docs);
  job.goal = readGoal(job.goalText, job.docs);
  logTo(job, 'human', i >= 0 ? 'revised document' : 'added document', clean.name);
  save(job);
  return run(id, opts);
}

/** Human sign-off. Approved text is written to the outbox exactly once; nothing is sent anywhere. */
export function decide(id: string, actionId: string, approve: boolean, who: string): Job {
  const job = load(id);
  const name = String(who ?? '').trim();
  if (!name) throw new Error('Give the name of the person deciding');
  const a = job.actions.find((x) => x.id === actionId);
  if (!a) throw new Error('Unknown action');
  if (a.status !== 'awaiting_approval') {
    logTo(job, name, 'ignored repeat decision', `${a.title} is already ${a.status}`);
    save(job);
    return job;
  }
  a.status = approve ? 'approved' : 'rejected';
  a.decidedBy = name.slice(0, 80);
  a.decidedAt = now();
  if (approve) {
    const out = join(jobDir(id), 'outbox');
    mkdirSync(out, { recursive: true });
    a.file = `outbox/${a.id}.txt`;
    try { writeFileSync(join(out, `${a.id}.txt`), `${a.body}\n\nApproved by ${a.decidedBy} at ${a.decidedAt}\n`, { flag: 'wx' }); }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
  }
  logTo(job, a.decidedBy, approve ? 'approved' : 'rejected', a.title);
  if (!job.actions.some((x) => x.status === 'awaiting_approval')) job.status = job.decision?.recommended ? 'done' : 'needs_human';
  save(job);
  return job;
}

/** The structured result another agent receives. Document text is left out. */
export function publicJob(job: Job) {
  const { docs, ...rest } = job;
  return {
    ...rest,
    documents: docs.map((d) => ({ name: d.name, kind: kindOf(d.name), sha: sha(d.text) })),
    humanApproval: 'Actions are approved only by a person in the web screen or command line, never through MCP.',
  };
}
