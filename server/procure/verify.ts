// Verification and audit: re-opens every citation, redoes the arithmetic, looks for disagreements
// between specialists, then ranks the vendors. It never changes what a specialist reported.
import { squash, type Doc, type Evidence } from './docs.ts';
import { policy, type Context, type SpecialistOutput } from './specialists.ts';

export interface Conflict { vendor: string; between: string[]; text: string; evidence: Evidence[] }
export interface Ranked {
  vendor: string; eligible: boolean; reasonsAgainst: string[]; openPoints: string[];
  quoted: number | null; levelled: number | null; latestArrival?: string; floatWeeks?: number;
  prequalification: string; deviations: number; missing: number;
}
export interface Decision {
  recommended: string | null; confidence: number; needsHumanReview: boolean; why: string[]; ranking: Ranked[];
}
export interface Verification {
  citationsChecked: number; citationsFailed: { specialist: string; evidence: Evidence }[];
  recomputed: number; arithmeticFailed: string[]; conflicts: Conflict[];
}

export function citationOk(docs: Doc[], e: Evidence): boolean {
  const line = docs.find((d) => d.name === e.doc)?.text.split('\n')[e.line - 1];
  return line !== undefined && squash(line).includes(squash(e.quote));
}

export function evidenceIn(value: unknown, out: Evidence[] = []): Evidence[] {
  if (Array.isArray(value)) value.forEach((v) => evidenceIn(v, out));
  else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (typeof o.doc === 'string' && typeof o.line === 'number' && typeof o.quote === 'string') out.push(o as unknown as Evidence);
    else Object.values(o).forEach((v) => evidenceIn(v, out));
  }
  return out;
}

export function verifyAndDecide(ctx: Context, outputs: Record<string, SpecialistOutput>): { verification: Verification; decision: Decision } {
  const pre = outputs.prequalification, lev = outputs.leveling, com = outputs.compliance, del = outputs.delivery;
  const v: Verification = { citationsChecked: 0, citationsFailed: [], recomputed: 0, arithmeticFailed: [], conflicts: [] };
  for (const o of Object.values(outputs))
    for (const e of evidenceIn([o.findings, o.vendors])) {
      v.citationsChecked++;
      if (!citationOk(ctx.docs, e)) v.citationsFailed.push({ specialist: o.specialist, evidence: e });
    }

  const names = [...new Set([pre, lev, com, del].flatMap((o) => Object.keys(o?.vendors ?? {})))].sort();
  const p = policy(ctx);
  const ranking: Ranked[] = names.map((vendor) => {
    const a = pre?.vendors[vendor], b = lev?.vendors[vendor], c = com?.vendors[vendor], d = del?.vendors[vendor];
    const against: string[] = [], open: string[] = [];
    if (b?.levelled != null) {
      v.recomputed++;
      const again = b.quoted + b.allowances.reduce((s: number, x: any) => s + (x.amount ?? 0), 0);
      if (Math.abs(again - b.levelled) > 0.5) v.arithmeticFailed.push(`${vendor}: levelled price does not add up`);
    }
    if (!a) against.push('not pre-qualified'); else if (a.verdict === 'fail') against.push('failed pre-qualification'); else if (a.verdict === 'flag') open.push('pre-qualification flag');
    if (b?.levelled == null) against.push('no readable price');
    if (!c) against.push('compliance not checked');
    else {
      if (c.deviates) against.push(`${c.deviates} specification deviation(s)`);
      if (c.open) open.push(`${c.open} requirement(s) not evidenced`);
    }
    if (!d || d.risk === 'unknown') open.push('delivery date not established');
    else if (d.floatWeeks < 0) against.push(`arrives ${-d.floatWeeks} week(s) late`);
    else if (d.risk === 'medium') open.push('delivery risk medium');
    for (const f of lev?.findings.filter((x) => x.vendor === vendor) ?? []) {
      if (f.code === 'arithmetic_mismatch') open.push('price lines do not match the total');
      if (f.code === 'silent_scope') open.push('scope item not mentioned');
      if (f.code === 'validity_short') open.push('bid expires before the order date');
      if (f.code === 'condition') open.push('conditional price');
    }
    return {
      vendor, eligible: against.length === 0, reasonsAgainst: against, openPoints: [...new Set(open)],
      quoted: b?.quoted ?? null, levelled: b?.levelled ?? null, latestArrival: d?.latestArrival, floatWeeks: d?.floatWeeks,
      prequalification: a?.verdict ?? 'not checked', deviations: c?.deviates ?? 0, missing: c?.open ?? 0,
    };
  });
  ranking.sort((x, y) => Number(y.eligible) - Number(x.eligible) || (x.levelled ?? Infinity) - (y.levelled ?? Infinity) || x.vendor.localeCompare(y.vendor));

  // Disagreements: a cheap or fast-looking answer from one specialist that another contradicts.
  const priced = ranking.filter((r) => r.levelled != null);
  const cheapestQuoted = [...priced].sort((x, y) => x.quoted! - y.quoted!)[0];
  const cheapestLevelled = [...priced].sort((x, y) => x.levelled! - y.levelled!)[0];
  // Every conflict carries the document lines behind it, taken from the specialists' own findings for that vendor.
  const cite = (vendor: string, ...from: (typeof lev)[]) => from.flatMap((o) => o?.findings.filter((f) => f.vendor === vendor).flatMap((f) => f.evidence) ?? []).slice(0, 4);
  if (cheapestQuoted && cheapestLevelled && cheapestQuoted.vendor !== cheapestLevelled.vendor)
    v.conflicts.push({ vendor: cheapestQuoted.vendor, between: ['quoted price', 'bid_leveling'], evidence: [...cite(cheapestQuoted.vendor, lev), ...cite(cheapestLevelled.vendor, lev)].slice(0, 4), text: `${cheapestQuoted.vendor} has the lowest quoted price but ${cheapestLevelled.vendor} is lowest on the same scope.` });
  if (cheapestLevelled && !cheapestLevelled.eligible)
    v.conflicts.push({ vendor: cheapestLevelled.vendor, between: ['bid_leveling', 'technical_compliance / delivery_risk / pre-qualification'], evidence: cite(cheapestLevelled.vendor, com, del, pre), text: `${cheapestLevelled.vendor} is cheapest but is not eligible: ${cheapestLevelled.reasonsAgainst.join('; ')}.` });
  for (const f of del?.findings.filter((x) => x.code === 'lead_time_conflict') ?? [])
    v.conflicts.push({ vendor: f.vendor, between: ['bid', 'datasheet'], evidence: f.evidence, text: f.text });

  const top = ranking.find((r) => r.eligible);
  const why: string[] = [];
  // Starts at 0.95; every doubt about the recommended vendor takes some away.
  let confidence = 0.95;
  if (!top) {
    why.push('No vendor passes every check, so no award is recommended.');
    confidence = 0;
  } else {
    why.push(`${top.vendor} has the lowest levelled price (${top.levelled}) among vendors that pass pre-qualification, specification and delivery checks.`);
    if (top.floatWeeks !== undefined) why.push(`Latest arrival ${top.latestArrival}, ${top.floatWeeks} week(s) of float.`);
    for (const point of top.openPoints) why.push(`Open point: ${point}.`);
    confidence -= 0.05 * top.openPoints.length + 0.05 * v.conflicts.filter((c) => c.vendor === top.vendor).length;
    if (ctx.goal.budget === undefined) why.push('No budget given, so affordability is not checked.');
    else if (top.levelled! > ctx.goal.budget) { why.push(`It is above the budget ${ctx.goal.budget}: a budget decision is needed.`); confidence -= 0.2; }
  }
  confidence -= 0.2 * Math.min(1, v.citationsFailed.length) + 0.2 * Math.min(1, v.arithmeticFailed.length);
  confidence = Math.max(0, Math.round(confidence * 100) / 100);
  return {
    verification: v,
    decision: { recommended: top?.vendor ?? null, confidence, needsHumanReview: confidence < p.confidenceFloor.value || !!v.citationsFailed.length, why, ranking },
  };
}
