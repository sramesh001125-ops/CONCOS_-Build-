// The four specialists. Each is described by what it takes in and what it returns, and works on its own.
import { addWeeks, csv, field, fields, isoDate, keyLines, kindOf, norm, number, weeksBetween, type Doc, type Evidence, type Field, type Kind } from './docs.ts';
import { readFields, type Generate, type Usage } from './llm.ts';

export interface Context { docs: Doc[]; goal: Goal; generate?: Generate; usage: Usage; notes: string[] }
export interface Goal { package?: string; budget?: number; currency?: string; orderBy?: string; requiredOnSite?: string; sources: Record<string, string> }

export type Verdict = 'pass' | 'flag' | 'fail';
export interface Finding { vendor: string; code: string; severity: 'info' | 'warn' | 'block'; text: string; evidence: Evidence[] }
export interface SpecialistOutput {
  specialist: string;
  status: 'ok' | 'needs_human';
  confidence: number;
  vendors: Record<string, any>;
  findings: Finding[];
  handoff: string[];
}
export interface Specialist {
  id: string;
  title: string;
  version: string;
  description: string;
  consumes: Kind[];
  produces: string;
  returns: string;
  run: (ctx: Context) => Promise<SpecialistOutput>;
}

const of = (ctx: Context, kind: Kind) => ctx.docs.filter((d) => kindOf(d.name) === kind);
const one = (ctx: Context, kind: Kind) => of(ctx, kind)[0];
export const vendorKey = (name: string) => norm(name);

async function readDoc(ctx: Context, doc: Doc, wanted: Record<string, [string, ...string[]]>): Promise<Record<string, Field | undefined>> {
  const out: Record<string, Field | undefined> = {};
  const missing: Record<string, string> = {};
  for (const [name, [help, ...aliases]] of Object.entries(wanted)) {
    out[name] = field(doc, ...aliases);
    if (!out[name]) missing[name] = help;
  }
  if (ctx.generate && Object.keys(missing).length) {
    try {
      Object.assign(out, await readFields(ctx.generate, doc, missing, ctx.usage));
    } catch (e) {
      ctx.notes.push(`Gemini could not read ${doc.name}: ${(e as Error).message.slice(0, 160)}`);
    }
  }
  return out;
}

const list = (f: Field[]) => f.flatMap((x) => x.value.split(/[;,]/).map((v) => ({ item: norm(v), label: v.trim(), ev: x.ev })).filter((v) => v.item));

export interface Bid {
  vendor: string; doc: string;
  total?: Field; delivery?: Field; validUntil?: Field; warranty?: Field;
  included: ReturnType<typeof list>; excluded: ReturnType<typeof list>;
  conditions: Field[]; lines: { label: string; amount: number; ev: Evidence }[];
}

export async function readBids(ctx: Context): Promise<{ bids: Bid[]; unread: string[] }> {
  const bids: Bid[] = [];
  const unread: string[] = [];
  for (const doc of of(ctx, 'bid')) {
    const f = await readDoc(ctx, doc, {
      vendor: ['Name of the bidding company', 'vendor', 'bidder', 'supplier', 'company'],
      total: ['Total quoted price with currency', 'total price', 'total', 'quoted price', 'bid price', 'lump sum price'],
      delivery: ['Delivery lead time in weeks, a number or a range', 'delivery', 'lead time', 'delivery period'],
      validUntil: ['Date until which the bid is valid, YYYY-MM-DD', 'bid valid until', 'valid until', 'validity'],
      warranty: ['Warranty period', 'warranty'],
    });
    if (!f.vendor) { unread.push(`${doc.name}: no vendor name found`); continue; }
    const lines = keyLines(doc).flatMap((l) => {
      if (l.key !== 'line') return [];
      const [label, amount] = l.value.split('|');
      const n = number(amount);
      return n === undefined ? [] : [{ label: label.trim(), amount: n, ev: l.ev }];
    });
    bids.push({
      vendor: f.vendor.value, doc: doc.name, total: f.total, delivery: f.delivery, validUntil: f.validUntil, warranty: f.warranty,
      included: list(fields(doc, 'included', 'includes', 'inclusions')),
      excluded: list(fields(doc, 'excluded', 'excludes', 'exclusions', 'not included')),
      conditions: fields(doc, 'condition', 'conditions', 'subject to'),
      lines,
    });
  }
  const seen = new Map<string, string>();
  for (const b of bids) {
    const k = vendorKey(b.vendor);
    if (seen.has(k)) unread.push(`${b.doc} and ${seen.get(k)} are both from ${b.vendor}: say which one counts`);
    else seen.set(k, b.doc);
  }
  return { bids: bids.filter((b) => seen.get(vendorKey(b.vendor)) === b.doc), unread };
}

export function policy(ctx: Context) {
  const d = one(ctx, 'policy');
  const read = (alias: string, fallback: number) => {
    const f = d && field(d, alias);
    const n = number(f?.value);
    return n === undefined ? { value: fallback, ev: [] as Evidence[], isDefault: true } : { value: n, ev: [f!.ev], isDefault: false };
  };
  return {
    maxTrir: read('maximum trir', 2),
    minFloat: read('minimum float weeks', 2),
    confidenceFloor: read('confidence floor', 0.75),
  };
}

const result = (id: string, vendors: Record<string, any>, findings: Finding[], handoff: string[], confidence: number): SpecialistOutput => ({
  specialist: id,
  status: handoff.length ? 'needs_human' : 'ok',
  confidence: Math.max(0, Math.round(confidence * 100) / 100),
  vendors,
  findings,
  handoff,
});

const vendorSpecialist: Specialist = {
  id: 'vendor_prequalification', title: 'Vendor discovery and pre-qualification', version: '1.0',
  description: 'Checks each bidder against the vendor register: licence, safety rate, open litigation and past lateness. Lists registered vendors who have not bid.',
  consumes: ['bid', 'vendors'], produces: 'prequalification', returns: 'pass / flag / fail per vendor, with the register row used',
  async run(ctx) {
    const { bids, unread } = await readBids(ctx);
    const register = of(ctx, 'vendors').flatMap(csv);
    const p = policy(ctx);
    const vendors: Record<string, any> = {};
    const findings: Finding[] = [];
    const handoff = [...unread];
    let confidence = 0.95;
    for (const b of bids) {
      const rec = register.find((r) => vendorKey(r.row.vendor ?? '') === vendorKey(b.vendor));
      const add = (severity: Finding['severity'], code: string, text: string, evidence: Evidence[]) => findings.push({ vendor: b.vendor, code, severity, text, evidence });
      if (!rec) {
        add('warn', 'not_in_register', 'Not found in the vendor register, so licence and safety cannot be checked.', []);
        handoff.push(`${b.vendor}: not in the vendor register`);
        vendors[b.vendor] = { verdict: 'flag' satisfies Verdict, known: false };
        confidence -= 0.1;
        continue;
      }
      let verdict: Verdict = 'pass';
      const until = isoDate(rec.row.licence_valid_until);
      const trir = number(rec.row.trir);
      const cases = number(rec.row.open_litigation);
      const orders = number(rec.row.past_orders);
      const late = number(rec.row.late_orders);
      if (!until) { add('warn', 'licence_unknown', 'No licence expiry date in the register.', [rec.ev]); verdict = 'flag'; }
      else if (ctx.goal.orderBy && until < ctx.goal.orderBy) { add('block', 'licence_expired', `Licence expires ${until}, before the order date ${ctx.goal.orderBy}.`, [rec.ev]); verdict = 'fail'; }
      if (trir === undefined) { add('warn', 'safety_unknown', 'No safety rate (TRIR) in the register.', [rec.ev]); if (verdict === 'pass') verdict = 'flag'; }
      else if (trir > p.maxTrir.value) { add('block', 'safety_over_limit', `Safety rate ${trir} is above the limit ${p.maxTrir.value}${p.maxTrir.isDefault ? ' (default, no policy line)' : ''}.`, [rec.ev, ...p.maxTrir.ev]); verdict = 'fail'; }
      if (cases) { add('warn', 'open_litigation', `${cases} open legal case(s).`, [rec.ev]); if (verdict === 'pass') verdict = 'flag'; }
      vendors[b.vendor] = { verdict, known: true, lateRate: orders ? Math.round(((late ?? 0) / orders) * 100) / 100 : undefined, pastOrders: orders, registerRow: rec.ev };
    }
    const bidding = new Set(bids.map((b) => vendorKey(b.vendor)));
    for (const r of register.filter((x) => x.row.vendor && !bidding.has(vendorKey(x.row.vendor))))
      findings.push({ vendor: r.row.vendor, code: 'registered_not_bidding', severity: 'info', text: 'In the register but has not bid.', evidence: [r.ev] });
    return result('vendor_prequalification', vendors, findings, handoff, confidence);
  },
};

const bidSpecialist: Specialist = {
  id: 'bid_leveling', title: 'Bid evaluation and levelling', version: '1.0',
  description: 'Puts all bids on one common scope: adds allowances for excluded or unmentioned items, checks arithmetic and validity, and lists conditions.',
  consumes: ['bid', 'scope'], produces: 'leveling', returns: 'quoted and levelled price per vendor, allowances, conditions',
  async run(ctx) {
    const { bids, unread } = await readBids(ctx);
    const scope = of(ctx, 'scope').flatMap(csv).filter((r) => r.row.item);
    const vendors: Record<string, any> = {};
    const findings: Finding[] = [];
    const handoff = [...unread];
    let confidence = 0.95;
    for (const b of bids) {
      const add = (severity: Finding['severity'], code: string, text: string, evidence: Evidence[]) => findings.push({ vendor: b.vendor, code, severity, text, evidence });
      const total = number(b.total?.value);
      if (total === undefined) {
        add('block', 'price_unreadable', 'No total price could be read from the bid.', []);
        handoff.push(`${b.vendor}: price not readable in ${b.doc}`);
        vendors[b.vendor] = { quoted: null, levelled: null, allowances: [] };
        confidence -= 0.2;
        continue;
      }
      const allowances: { item: string; amount: number | null; reason: 'excluded' | 'not mentioned'; evidence: Evidence[] }[] = [];
      for (const s of scope) {
        const want = norm(s.row.item);
        const hit = (xs: Bid['included']) => xs.find((x) => x.item.includes(want) || want.includes(x.item));
        const out = hit(b.excluded);
        if (!out && hit(b.included)) continue;
        const amount = number(s.row.allowance) ?? null;
        const reason = out ? 'excluded' : 'not mentioned';
        allowances.push({ item: s.row.item, amount, reason, evidence: out ? [out.ev, s.ev] : [s.ev] });
        add('warn', out ? 'excluded_scope' : 'silent_scope', `${s.row.item} is ${out ? 'excluded' : 'not mentioned (possible hidden exclusion)'}; ${amount === null ? 'no allowance is available' : `allowance ${amount} added`}.`, out ? [out.ev, s.ev] : [s.ev]);
        if (amount === null) handoff.push(`${b.vendor}: no allowance for ${s.row.item}`);
        if (!out) confidence -= 0.03;
      }
      if (b.lines.length) {
        const sum = b.lines.reduce((a, l) => a + l.amount, 0);
        if (Math.abs(sum - total) > 0.5) {
          add('block', 'arithmetic_mismatch', `Price lines add up to ${sum} but the stated total is ${total}.`, [b.total!.ev, ...b.lines.map((l) => l.ev)]);
          handoff.push(`${b.vendor}: ask which price is right (${sum} or ${total})`);
          confidence -= 0.1;
        }
      }
      const valid = isoDate(b.validUntil?.value);
      if (!valid) add('warn', 'validity_unknown', 'No bid validity date.', []);
      else if (ctx.goal.orderBy && valid < ctx.goal.orderBy) add('warn', 'validity_short', `Bid expires ${valid}, before the order date ${ctx.goal.orderBy}.`, [b.validUntil!.ev]);
      for (const c of b.conditions) add('warn', 'condition', `Condition: ${c.value}`, [c.ev]);
      const levelled = total + allowances.reduce((a, x) => a + (x.amount ?? 0), 0);
      if (ctx.goal.budget !== undefined && levelled > ctx.goal.budget) add('warn', 'over_budget', `Levelled price ${levelled} is above the budget ${ctx.goal.budget}.`, [b.total!.ev]);
      vendors[b.vendor] = { quoted: total, levelled, allowances, validUntil: valid, warranty: b.warranty?.value, priceEvidence: b.total!.ev, readBy: b.total!.by };
    }
    if (!scope.length) { handoff.push('No scope list: bids cannot be levelled on a common basis'); confidence -= 0.3; }
    return result('bid_leveling', vendors, findings, handoff, confidence);
  },
};

interface Requirement { id: string; name: string; rule: 'atLeast' | 'atMost' | 'equals'; target: string; ev: Evidence }

export function requirements(ctx: Context): Requirement[] {
  return of(ctx, 'spec').flatMap((d) =>
    d.text.split('\n').flatMap((raw, i) => {
      const m = raw.match(/^\s*(R\d+)[.)]\s*([^:]{2,80}):\s*(.+?)\s*$/);
      if (!m) return [];
      const rule = /^(at least|minimum|not less than)\b/i.test(m[3]) ? 'atLeast' : /^(at most|maximum|not more than)\b/i.test(m[3]) ? 'atMost' : 'equals';
      const target = m[3].replace(/^(at least|minimum|not less than|at most|maximum|not more than)\s+/i, '');
      return [{ id: m[1], name: m[2].trim(), rule, target, ev: { doc: d.name, line: i + 1, quote: raw.trim() } } satisfies Requirement];
    }),
  );
}

const unitOf = (s: string) => norm(s.replace(/[\d.,]+/, ''));

export function judge(req: Pick<Requirement, 'rule' | 'target'>, offered: string): 'complies' | 'deviates' | 'unclear' {
  if (req.rule === 'equals') {
    const a = norm(req.target);
    const b = norm(offered);
    return a === b || (` ${b} `).includes(` ${a} `) && !/\b(not|except|without|pending)\b/.test(b) ? 'complies' : 'deviates';
  }
  const want = number(req.target);
  const got = number(offered);
  if (want === undefined || got === undefined || unitOf(req.target) !== unitOf(offered)) return 'unclear';
  return (req.rule === 'atLeast' ? got >= want : got <= want) ? 'complies' : 'deviates';
}

const complianceSpecialist: Specialist = {
  id: 'technical_compliance', title: 'Technical compliance', version: '1.0',
  description: 'Compares each vendor datasheet with every numbered requirement of the specification, citing both documents.',
  consumes: ['spec', 'datasheet', 'bid'], produces: 'compliance', returns: 'complies / deviates / missing per requirement and vendor',
  async run(ctx) {
    const { bids } = await readBids(ctx);
    const reqs = requirements(ctx);
    const vendors: Record<string, any> = {};
    const findings: Finding[] = [];
    const handoff: string[] = [];
    let confidence = 0.95;
    if (!reqs.length) { handoff.push('No numbered requirements (R1., R2. …) found in the specification'); confidence = 0; }
    for (const b of bids) {
      const sheets = of(ctx, 'datasheet').filter((d) => vendorKey(field(d, 'vendor', 'manufacturer', 'supplier')?.value ?? '') === vendorKey(b.vendor));
      const rows: any[] = [];
      for (const r of reqs) {
        let hit: Field | undefined;
        for (const d of sheets) hit ??= field(d, norm(r.name));
        if (!hit && ctx.generate)
          for (const d of sheets) {
            try { hit ??= (await readFields(ctx.generate, d, { value: `The value the vendor states for "${r.name}" (same unit as "${r.target}")` }, ctx.usage)).value; }
            catch (e) { ctx.notes.push(`Gemini could not read ${d.name}: ${(e as Error).message.slice(0, 160)}`); }
          }
        const status = hit ? judge(r, hit.value) : 'missing';
        rows.push({ id: r.id, requirement: r.name, required: `${r.rule === 'atLeast' ? 'at least ' : r.rule === 'atMost' ? 'at most ' : ''}${r.target}`, offered: hit?.value ?? null, status, evidence: [r.ev, ...(hit ? [hit.ev] : [])] });
        if (status !== 'complies') {
          findings.push({ vendor: b.vendor, code: status, severity: status === 'deviates' ? 'block' : 'warn', text: `${r.id} ${r.name}: ${status === 'missing' ? 'no value in the datasheet' : `offered "${hit!.value}", required "${rows.at(-1).required}"`}.`, evidence: rows.at(-1).evidence });
          if (status !== 'deviates') confidence -= 0.04;
        }
      }
      if (!sheets.length) handoff.push(`${b.vendor}: no datasheet submitted`);
      vendors[b.vendor] = {
        rows,
        complies: rows.filter((x) => x.status === 'complies').length,
        deviates: rows.filter((x) => x.status === 'deviates').length,
        open: rows.filter((x) => x.status === 'missing' || x.status === 'unclear').length,
      };
    }
    return result('technical_compliance', vendors, findings, handoff, confidence);
  },
};

const weeksRange = (s?: string) => {
  const m = s?.match(/(\d+(?:\.\d+)?)\s*(?:-|to|–)\s*(\d+(?:\.\d+)?)\s*weeks?/i) ?? s?.match(/(\d+(?:\.\d+)?)()\s*weeks?/i);
  return m ? ([Number(m[1]), Number(m[2] || m[1])] as [number, number]) : undefined;
};

const deliverySpecialist: Specialist = {
  id: 'delivery_risk', title: 'Delivery risk', version: '1.0',
  description: 'Turns each bid lead time into an arrival date range from the order date and compares it with the required-on-site date and past lateness.',
  consumes: ['bid', 'project', 'datasheet', 'vendors'], produces: 'delivery', returns: 'earliest and latest arrival, float in weeks, risk level',
  async run(ctx) {
    const { bids } = await readBids(ctx);
    const project = one(ctx, 'project');
    const p = policy(ctx);
    const register = of(ctx, 'vendors').flatMap(csv);
    const vendors: Record<string, any> = {};
    const findings: Finding[] = [];
    const handoff: string[] = [];
    let confidence = 0.9;
    const extra = (...aliases: string[]) => {
      const f = project && field(project, ...aliases);
      return { weeks: weeksRange(f?.value)?.[1] ?? 0, ev: f ? [f.ev] : [] };
    };
    const review = extra('submittal review');
    const shipping = extra('shipping', 'transit');
    const { orderBy, requiredOnSite } = ctx.goal;
    if (!orderBy) handoff.push('No order date: say when the order will be placed');
    if (!requiredOnSite) handoff.push('No required-on-site date');
    for (const b of bids) {
      const add = (severity: Finding['severity'], code: string, text: string, evidence: Evidence[]) => findings.push({ vendor: b.vendor, code, severity, text, evidence });
      const bidWeeks = weeksRange(b.delivery?.value);
      if (!bidWeeks) {
        add('block', 'lead_time_unknown', 'No lead time in weeks could be read from the bid.', b.delivery ? [b.delivery.ev] : []);
        handoff.push(`${b.vendor}: lead time not stated`);
        vendors[b.vendor] = { risk: 'unknown' };
        confidence -= 0.15;
        continue;
      }
      let [lo, hi] = bidWeeks;
      const sheet = of(ctx, 'datasheet').find((d) => vendorKey(field(d, 'vendor', 'manufacturer', 'supplier')?.value ?? '') === vendorKey(b.vendor));
      const sheetLead = sheet && field(sheet, 'lead time', 'standard lead time');
      const sheetWeeks = weeksRange(sheetLead?.value);
      if (sheetWeeks && (sheetWeeks[1] > hi || sheetWeeks[1] < lo)) {
        add('warn', 'lead_time_conflict', `Bid says ${b.delivery!.value} but the datasheet says ${sheetLead!.value}. The longer figure is used.`, [b.delivery!.ev, sheetLead!.ev]);
        hi = Math.max(hi, sheetWeeks[1]);
        confidence -= 0.05;
      }
      const row = register.find((r) => vendorKey(r.row.vendor ?? '') === vendorKey(b.vendor));
      const orders = number(row?.row.past_orders);
      const lateRate = orders ? (number(row?.row.late_orders) ?? 0) / orders : undefined;
      if (!orderBy || !requiredOnSite) { vendors[b.vendor] = { risk: 'unknown', leadWeeks: [lo, hi] }; continue; }
      const earliest = addWeeks(orderBy, review.weeks + lo + shipping.weeks);
      const latest = addWeeks(orderBy, review.weeks + hi + shipping.weeks);
      const float = weeksBetween(latest, requiredOnSite);
      const risk = float < 0 ? 'high' : float < p.minFloat.value || (lateRate ?? 0) > 0.3 ? 'medium' : 'low';
      const ev = [b.delivery!.ev, ...review.ev, ...shipping.ev];
      if (float < 0) add('block', 'late', `Latest arrival ${latest} is ${-float} weeks after the required date ${requiredOnSite}.`, ev);
      else if (float < p.minFloat.value) add('warn', 'thin_float', `Only ${float} weeks of float (minimum wanted ${p.minFloat.value}).`, ev);
      if ((lateRate ?? 0) > 0.3) add('warn', 'late_history', `Late on ${Math.round(lateRate! * 100)}% of past orders.`, [row!.ev]);
      vendors[b.vendor] = { risk, leadWeeks: [lo, hi], earliestArrival: earliest, latestArrival: latest, floatWeeks: float, reviewWeeks: review.weeks, shippingWeeks: shipping.weeks, evidence: ev };
    }
    return result('delivery_risk', vendors, findings, handoff, confidence);
  },
};

export const SPECIALISTS: Specialist[] = [vendorSpecialist, bidSpecialist, complianceSpecialist, deliverySpecialist];

export const describe = () =>
  SPECIALISTS.map(({ id, title, version, description, consumes, produces, returns }) => ({ id, title, version, description, takes: consumes, produces, returns }));

export function readGoal(text: string, docs: Doc[]): Goal {
  const project = docs.find((d) => kindOf(d.name) === 'project');
  const goal: Goal = { sources: {} };
  const fromDoc = (...a: string[]) => (project ? field(project, ...a) : undefined);
  const put = <K extends 'package' | 'budget' | 'currency' | 'orderBy' | 'requiredOnSite'>(key: K, inGoal: Goal[K] | undefined, f: Field | undefined, parsed: Goal[K] | undefined) => {
    if (inGoal !== undefined) { goal[key] = inGoal; goal.sources[key] = 'goal text'; }
    else if (parsed !== undefined) { goal[key] = parsed; goal.sources[key] = `${f!.ev.doc} line ${f!.ev.line}`; }
  };
  const date = '(\\d{4}-\\d{2}-\\d{2})';
  const pick = (re: RegExp) => text.match(re)?.[1];
  const pk = fromDoc('package');
  put('package', pick(/get the (.+?) package\b/i), pk, pk?.value);
  const bg = fromDoc('budget');
  const money = pick(/budget(?:\s+of)?\s*(?:USD|INR|Rs\.?|₹|\$)?\s*([\d,]+(?:\.\d+)?(?:\s*(?:crore|lakh|million))?)/i);
  put('budget', number(money), bg, number(bg?.value));
  const cur = pick(/\b(USD|INR)\b/) ?? (/₹|\bRs\.?\s?\d/.test(text) ? 'INR' : undefined);
  put('currency', cur, bg, bg?.value.match(/\b(USD|INR)\b/)?.[1]);
  const ob = fromDoc('order by');
  put('orderBy', isoDate(pick(new RegExp(`order(?:ed)?\\s+(?:by|on|before)\\s+${date}`, 'i'))), ob, isoDate(ob?.value));
  const ros = fromDoc('required on site');
  put('requiredOnSite', isoDate(pick(new RegExp(`(?:on site|delivered)\\s+by\\s+${date}`, 'i'))), ros, isoDate(ros?.value));
  return goal;
}
