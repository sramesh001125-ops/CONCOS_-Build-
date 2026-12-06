// The eight procurement specialists as MCP tools. Each returns one versioned envelope (SCHEMA) so another agent can use the result without copying text.
// Document tools are stateless: they read only the documents the caller sends (or a built-in sample) and store nothing.
// There is no ordering or approval tool; a person approves in the web screen.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import { z } from 'zod';
import type { Ctx } from '../core.ts';
import { allow, own, bad } from '../core.ts';
import { checkDocs, loadProject, kindOf, sha, type Doc } from './docs.ts';
import { gemini, MODEL, newUsage, costUsd } from './llm.ts';
import { SPECIALISTS, readGoal, type Context, type SpecialistOutput } from './specialists.ts';
import { verifyAndDecide, citationOk, evidenceIn } from './verify.ts';
import { storeForecast, setupOf, todayIST } from '../stores.ts';
import { byProject } from '../construction.ts';
import { addDays } from '../../shared/stock.ts';
import { levelBids } from '../../shared/rules.ts';

export const SCHEMA = 'buildcose.specialist-result/1.0';
const validate = new Ajv({ allErrors: true }).compile(JSON.parse(readFileSync(fileURLToPath(new URL('../../schemas/specialist-result.schema.json', import.meta.url)), 'utf8')));
const USERS = ['owner', 'manager', 'engineer'] as const;
const ids = { vendor_prequalification: 'prequalify_vendor', bid_leveling: 'level_bids', technical_compliance: 'check_specification_compliance', delivery_risk: 'assess_delivery_risk' } as const;

export const docInput = {
  sample: z.string().max(60).optional().describe('Name of a built-in fictional sample: alpha-switchgear or beta-chiller'),
  docs: z.array(z.object({ name: z.string().max(90), text: z.string().max(100_000) })).max(40).optional().describe('Your own documents. Name them bid-*.md, spec.md, datasheet-*.md, vendors.csv, scope.csv, project.md, policy.md'),
  goal: z.string().min(5).max(1000).optional().describe('Plain words, e.g. "Get the switchgear package, order by 2026-12-20, on site by 2027-03-01"'),
  orderBy: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  requiredOnSite: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  useModel: z.boolean().optional().describe('Let the configured Gemini model read fields the rules could not. Default false (rule-based, no cost).'),
};

function setup(a: any) {
  let docs: Doc[];
  if (a.sample) { try { docs = loadProject(a.sample); } catch (e: any) { bad(e.message); } }
  else if (a.docs?.length) docs = checkDocs(a.docs);
  else bad('Give either "sample" or "docs"');
  const goal = readGoal(a.goal ?? '', docs!);
  if (a.orderBy) { goal.orderBy = a.orderBy; goal.sources.orderBy = 'tool input'; }
  if (a.requiredOnSite) { goal.requiredOnSite = a.requiredOnSite; goal.sources.requiredOnSite = 'tool input'; }
  const raw = a.useModel ? gemini() : undefined;
  const timing = { ms: 0 };
  const generate = raw && (async (p: string) => { const t = Date.now(); try { return await raw(p); } finally { timing.ms += Date.now() - t; } });
  const ctx: Context & { timing: { ms: number } } = { docs: docs!, goal, generate, usage: newUsage(), notes: [], timing };
  return { ctx, modelNote: a.useModel && !generate ? 'useModel was requested but no GEMINI_API_KEY is set: rule-based reading was used.' : undefined };
}

/** The common envelope. Confidence is a heuristic (see confidenceMethod), not a calibrated probability. */
function envelope(agentId: string, tool: string, c: Ctx, a: { packageId?: string; projectId?: string; inputs: { name: string; sha: string }[]; calculated: object; findings: any[]; missing: string[]; warnings: string[];
  actions: string[]; confidence: number; method: string; ms: number; modelMs?: number; usage?: ReturnType<typeof newUsage>; modelUsed: boolean; currency?: string; evidence?: { checked: number; failed: number }; extra?: object }) {
  const warnings = [...a.warnings];
  const humanReview = a.confidence < 0.75 || a.missing.length > 0 || (a.evidence?.failed ?? 0) > 0 || a.findings.some((f) => f.severity === 'block');
  const out = {
    schema: SCHEMA, tool, agentId, jobId: `call_${randomBytes(5).toString('hex')}`, projectId: a.projectId ?? null, packageId: a.packageId ?? null,
    inputs: a.inputs, findings: a.findings, calculated: a.calculated, units: { currency: a.currency ?? null, dates: 'ISO 8601', durations: 'weeks unless stated' },
    evidence: { citationsChecked: a.evidence?.checked ?? 0, citationsFailed: a.evidence?.failed ?? 0, note: 'Each citation is re-opened in the source document and the quoted text must appear on that line.' },
    confidence: a.confidence, confidenceMethod: a.method,
    confidenceNote: 'Heuristic score from the factors named in confidenceMethod. It is not a calibrated probability.',
    missingInformation: a.missing, warnings, recommendedActions: a.actions, humanReviewRequired: humanReview,
    execution: { status: 'completed', serverMs: a.ms, modelResponseMs: a.modelUsed ? (a.modelMs ?? 0) : null, model: a.modelUsed ? MODEL : 'none (rule-based)', inputTokens: a.usage?.inputTokens ?? 0, outputTokens: a.usage?.outputTokens ?? 0, estimatedCostUsd: a.usage ? costUsd(a.usage) : 0 },
    approval: 'This result is advice. Orders and awards are approved only by a person in the web screen; no MCP tool does it.',
    ...a.extra,
  };
  if (!validate(out)) throw new Error(`Internal error: result does not match ${SCHEMA}: ${JSON.stringify(validate.errors?.slice(0, 3))}`);
  return out;
}

const method = 'Starts at 0.90 and loses points for each unreadable price, missing date, conflicting source or failed citation; see findings and missingInformation.';

async function runOne(c: Ctx, tool: string, specId: string, a: any) {
  allow(c.user, ...USERS);
  const t = Date.now(), { ctx, modelNote } = setup(a);
  const spec = SPECIALISTS.find((s) => s.id === specId)!;
  const out: SpecialistOutput = await spec.run(ctx);
  const cites = evidenceIn([out.findings, out.vendors]);
  const failed = cites.filter((e) => !citationOk(ctx.docs, e)).length;
  return envelope(specId, tool, c, {
    packageId: ctx.goal.package, inputs: ctx.docs.map((d) => ({ name: d.name, sha: sha(d.text) })), calculated: { vendors: out.vendors, specialistStatus: out.status },
    findings: out.findings, missing: out.handoff, warnings: [...ctx.notes, ...(modelNote ? [modelNote] : [])], currency: ctx.goal.currency,
    actions: out.handoff.map((h) => `Ask: ${h}`), confidence: out.confidence, method: spec.id === 'bid_leveling' ? `${method} Arithmetic is recomputed by verify_procurement_findings.` : method,
    ms: Date.now() - t, modelMs: (ctx as any).timing.ms, usage: ctx.usage, modelUsed: !!ctx.generate, evidence: { checked: cites.length, failed }, extra: { specialistVersion: spec.version },
  });
}

export function registerProcurementTools(tool: (name: string, description: string, shape: z.ZodRawShape, fn: (a: any) => Promise<object> | object) => void, c: Ctx) {
  tool('analyse_bid_package', 'Run all four document specialists on a bid package, then independently verify and rank the vendors. Returns the structured decision. Nothing is ordered.', docInput, async (a) => {
    allow(c.user, ...USERS);
    const t = Date.now(), { ctx, modelNote } = setup(a);
    const outputs: Record<string, SpecialistOutput> = {};
    for (const s of SPECIALISTS) outputs[s.produces] = await s.run(ctx);
    const { verification, decision } = verifyAndDecide(ctx, outputs);
    const handoff = [...new Set(Object.values(outputs).flatMap((o) => o.handoff))];
    return envelope('bid_package_conductor', 'analyse_bid_package', c, {
      packageId: ctx.goal.package, inputs: ctx.docs.map((d) => ({ name: d.name, sha: sha(d.text) })), currency: ctx.goal.currency,
      calculated: { recommended: decision.recommended, ranking: decision.ranking, verification },
      findings: Object.values(outputs).flatMap((o) => o.findings), missing: handoff, warnings: [...ctx.notes, ...decision.why.filter((w) => /No vendor|budget/.test(w)), ...(modelNote ? [modelNote] : [])],
      actions: decision.recommended ? [`Person to review the recommendation of ${decision.recommended}`] : ['No award recommended: resolve the missing points'], confidence: decision.confidence,
      method: 'Starts at 0.95; each open point on the recommended vendor, each unresolved conflict, any failed citation or arithmetic check, and a budget overrun reduce it.',
      ms: Date.now() - t, modelMs: (ctx as any).timing.ms, usage: ctx.usage, modelUsed: !!ctx.generate, evidence: { checked: verification.citationsChecked, failed: verification.citationsFailed.length },
      extra: { why: decision.why, needsHumanReview: decision.needsHumanReview },
    });
  });

  tool('level_bids', 'Compare bids like for like. Give either bids[] (amount, lead days, priced or unpriced exclusions) or bid documents / a sample. An exclusion without a price makes the comparison incomplete; it is never guessed.',
    { ...docInput, bids: z.array(z.object({ vendor: z.string().max(120), amount: z.number().positive(), leadDays: z.number().min(0).max(3650), exclusions: z.array(z.object({ item: z.string().max(200), cost: z.number().nullable() })).default([]) })).min(2).max(20).optional() },
    async (a) => {
      allow(c.user, ...USERS);
      if (a.bids) {
        const t = Date.now(), r = levelBids(a.bids);
        const unpriced = r.rows.filter((x: any) => x.unpriced?.length || x.unpriced === true);
        return envelope('bid_leveling', 'level_bids', c, { inputs: [{ name: 'bids (tool input)', sha: sha(a.bids) }], calculated: r, findings: [], missing: r.needsHuman ? ['An exclusion has no price, so the comparison is incomplete'] : [],
          warnings: unpriced.length ? ['Unpriced exclusions are reported, never estimated'] : [], actions: r.needsHuman ? ['Ask the vendor to price the exclusion'] : [], confidence: r.needsHuman ? 0.5 : 0.95,
          method: 'Deterministic arithmetic: amount plus the priced exclusions. 0.95 when every exclusion is priced; 0.5 when any is not.', ms: Date.now() - t, modelUsed: false });
      }
      return runOne(c, 'level_bids', 'bid_leveling', a);
    });
  tool('check_specification_compliance', 'Compare each bid and datasheet with the specification line by line (numbers and units converted). A low price never overrides a mandatory deviation.', docInput, (a) => runOne(c, 'check_specification_compliance', 'technical_compliance', a));
  tool('prequalify_vendor', 'Check each bidder against the vendor register and policy: licence, safety, litigation, past lateness. Returns pass, flag or fail with the row used.', docInput, (a) => runOne(c, 'prequalify_vendor', 'vendor_prequalification', a));
  tool('assess_delivery_risk', 'Compare lead times (bid, datasheet, review and shipping weeks) with the order and required-on-site dates. Float below zero is high risk. No probabilities are claimed.', docInput, (a) => runOne(c, 'assess_delivery_risk', 'delivery_risk', a));

  tool('verify_procurement_findings', 'Independent check. Re-opens every citation you supply (or all that the specialists produce for the documents), recomputes prices and looks for contradictions between specialists.',
    { ...docInput, citations: z.array(z.object({ doc: z.string().max(90), line: z.number().int().min(1), quote: z.string().max(500) })).max(200).optional().describe('Citations made by another agent, to be checked against the documents') },
    async (a) => {
      allow(c.user, ...USERS);
      const t = Date.now(), { ctx, modelNote } = setup(a);
      const supplied = (a.citations ?? []).map((e: any) => ({ ...e, valid: citationOk(ctx.docs, e) }));
      const outputs: Record<string, SpecialistOutput> = {};
      for (const s of SPECIALISTS) outputs[s.produces] = await s.run(ctx);
      const { verification, decision } = verifyAndDecide(ctx, outputs);
      const bad_ = supplied.filter((s: any) => !s.valid);
      return envelope('independent_verification', 'verify_procurement_findings', c, {
        packageId: ctx.goal.package, inputs: ctx.docs.map((d) => ({ name: d.name, sha: sha(d.text) })), currency: ctx.goal.currency,
        calculated: { suppliedCitations: supplied, verification, recommendedByRecheck: decision.recommended },
        findings: [...bad_.map((s: any) => ({ vendor: '-', code: 'citation_not_found', severity: 'block', text: `Quoted text not found at ${s.doc} line ${s.line}`, evidence: [] })), ...verification.conflicts.map((x) => ({ vendor: x.vendor, code: 'conflict', severity: 'warn', text: x.text, evidence: x.evidence }))],
        missing: [], warnings: [...verification.arithmeticFailed, ...(modelNote ? [modelNote] : [])], actions: verification.conflicts.length || bad_.length ? ['A person resolves the disagreements'] : [],
        confidence: Math.max(0, 0.95 - 0.3 * Math.min(1, bad_.length + verification.citationsFailed.length) - 0.05 * verification.conflicts.length - 0.3 * Math.min(1, verification.arithmeticFailed.length)),
        method: 'Starts at 0.95; failed citations, arithmetic mismatches and unresolved conflicts reduce it. Recomputation is independent of the specialists that produced the figures.',
        ms: Date.now() - t, modelMs: (ctx as any).timing.ms, usage: ctx.usage, modelUsed: !!ctx.generate, evidence: { checked: verification.citationsChecked + supplied.length, failed: verification.citationsFailed.length + bad_.length },
      });
    });

  tool('calculate_material_requirements', 'Material need for one project over a 7, 14 or 30 day horizon, from your stores and planning norms. Building-area norms, not a drawing take-off. Missing inputs are listed, not assumed.',
    { projectId: z.string(), horizonDays: z.union([z.literal(7), z.literal(14), z.literal(30)]).default(14) }, (a) => {
      allow(c.user, ...USERS);
      const t = Date.now(), p = own(c, 'project', a.projectId), rows = storeForecast(c, a.projectId), setup = setupOf(c.db, a.projectId);
      const indents = byProject(c, 'indent', a.projectId).filter((i) => i.status === 'approved');
      const today = todayIST();
      const missing = new Set<string>(['No drawing-based quantity take-off: building-area planning norms only', 'Confirmed supplier delivery dates for each material are not recorded (purchase orders carry no material or quantity)']);
      const lines = rows.map((m) => {
        const horizon = m.perDay * a.horizonDays;
        const planned = m.remaining === null ? horizon : Math.min(horizon, m.remaining);
        // Approved indents not yet received: supply that is asked for and approved, but no supplier has confirmed a date. Shown, not counted as confirmed incoming.
        const approvedNotReceived = Math.round(indents.flatMap((i) => i.lines).filter((l: any) => m.itemIds.includes(l.itemId)).reduce((x: number, l: any) => x + Math.max(0, (l.approvedQty ?? 0) - (l.received ?? 0)), 0) * 100) / 100;
        const reserved = 0; // reservations are not a recorded concept; stock is shared across the project
        const net = Math.max(0, Math.round((planned + m.safety - Math.max(0, m.onHand - reserved)) * 100) / 100);
        const orderBy = m.runsOut ? addDays(m.runsOut, -(setup.leadDays ?? 7)) : null;
        if (!m.perDay) missing.add(`${m.label}: no usage rate (no issues recorded and no remaining need)`);
        if (!m.safety) missing.add(`${m.label}: no minimum (safety) level set in Stores, so safety stock is 0`);
        return { material: m.label, unit: m.unit, totalEstimatedNeed: m.totalNeed, plannedInHorizon: Math.round(planned * 100) / 100, usableStock: m.onHand, reserved, reservedNote: 'No reservation records exist; 0 means none recorded',
          confirmedIncoming: 0, approvedIndentNotYetReceived: approvedNotReceived, safetyStock: m.safety, netRequired: net, netRequiredIfApprovedIndentsArrive: Math.max(0, Math.round((net - approvedNotReceived) * 100) / 100),
          usagePerDay: m.perDay, daysOfStock: m.daysLeft, runsOut: m.runsOut, supplierLeadDays: setup.leadDays ?? 7, recommendedOrderBy: orderBy, orderDateIsPast: !!orderBy && orderBy < today,
          basis: m.basis, formula: 'net = max(0, planned in horizon + safety stock − (usable stock − reserved) − confirmed incoming before the need date); planned = min(usage per day × horizon, remaining need)',
          sources: [`storeForecast:${a.projectId}`, ...indents.map((i) => `indent:${i.id}`)], notes: m.notes, confidence: m.confidence };
      });
      return envelope('material_planning', 'calculate_material_requirements', c, { projectId: p.id, inputs: [{ name: `stores:${p.id}`, sha: sha(rows) }], calculated: { horizonDays: a.horizonDays, lines },
        findings: lines.filter((l) => l.netRequired > 0).map((l) => ({ vendor: '-', code: 'shortfall', severity: 'warn', text: `${l.material}: net ${l.netRequired} ${l.unit} needed in ${a.horizonDays} days`, evidence: [] })),
        missing: [...missing], warnings: ['A usage rate from recent issues is observed; one from building size is only a planning norm'], actions: lines.some((l) => l.netRequired > 0) ? ['Person decides what to order'] : [],
        confidence: lines.length ? Math.min(...lines.map((l) => l.confidence)) : 0, method: 'Lowest confidence of the material lines; each is 0.8 from 7+ days of recorded use, 0.6 from 3+, 0.4 from building size only, 0.3 otherwise. Heuristic.',
        ms: Date.now() - t, modelUsed: false });
    });
}
void kindOf;
