// The agents. Each reads records, reports findings with sources and confidence, and may PROPOSE an action.
// None of them writes a business record: a person with the right role has to approve every proposal.
import { type Ctx, STAFF } from '../core.ts';
import type { Doc } from '../db.ts';
import { wagesSummary } from '../construction.ts';
import { storeForecast, todayIST } from '../stores.ts';
import { rows, cashFlow } from '../registers.ts';
import { wageFor, boqTotal, checkEntry, raBill, levelBids, r2 } from '../../shared/rules.ts';
import { matchFor } from '../../shared/exchange.ts';
import { addDays } from '../../shared/stock.ts';
import { AGENTS, MODULES, GROUPS, type Role } from '../../shared/catalog.ts';
import { MATERIALS } from '../../shared/materials.ts';

export interface Finding { agent: number; severity: 'ok' | 'warn' | 'alert'; finding: string; sources: string[]; confidence: number; action: string; needsHuman: boolean }
export interface Proposal { agent: number; title: string; why: string; roles: Role[]; path: string; body: Record<string, unknown>; sources: string[]; confidence: number }
export interface Env { c: Ctx; pid: string; goal: string }
export interface Out { findings: Finding[]; proposals: Proposal[] }

const ENG: Role[] = ['owner', 'manager', 'engineer'];
const SITE: Role[] = [...ENG, 'supervisor'];
const MONEY: Role[] = ['owner', 'manager', 'accountant', 'auditor'];
const HIRE: Role[] = ['owner', 'manager', 'supervisor', 'hirer', 'mastri'];
const ALL = STAFF;

function kit(agent: number, e: Env) {
  const out: Out = { findings: [], proposals: [] };
  const { db, user } = e.c;
  return {
    out,
    all: (kind: string) => db.list(kind, user.org),
    here: (kind: string) => db.list(kind, user.org).filter((x) => x.projectId === e.pid),
    reg: (key: string) => rows(e.c, key, e.pid),
    project: () => db.get('project', e.pid)!,
    t: todayIST(),
    say(severity: Finding['severity'], finding: string, sources: string[] = [], action = 'No action needed', confidence = 1) {
      out.findings.push({ agent, severity, finding, sources, confidence, action, needsHuman: severity !== 'ok' });
    },
    propose(p: Omit<Proposal, 'agent'>) { out.proposals.push({ agent, ...p }); },
    // A drafted message. It is kept in the app's outbox after approval; nothing is sent outside.
    follow(to: string, text: string, sources: string[], confidence = 0.9) {
      out.proposals.push({ agent, title: `Follow up with ${to}`, why: text, roles: SITE, path: '/agent/message', body: { to, text }, sources, confidence });
    },
    done(okText: string) { if (!out.findings.length) this.say('ok', okText); return out; },
  };
}

const SKILL_WORDS: Record<string, string> = {
  'mason|brick|plaster|masonry|राजमिस्त्री|मिस्त्री|మేస్త్రీ': 'Mason', 'bar ?bend|rebar|steel fix|सरिया': 'Bar bender', 'carpent|shutter|wood|बढ़ई|వడ్రంగి': 'Carpenter',
  'paint|पेंटर|పెయింటర్': 'Painter', 'plumb|प्लंबर|ప్లంబర్': 'Plumber', 'electric|wiring|बिजली|ఎలక్ట్రీషియన్': 'Electrician', 'til(e|ing)|floor': 'Tile layer', 'weld': 'Welder', 'water ?proof': 'Waterproofing', 'helper|labour|मज़दूर|కూలీ': 'Helper',
};
export const skillIn = (text: string) => Object.entries(SKILL_WORDS).find(([re]) => new RegExp(re, 'i').test(text))?.[1];

/** Reads a request such as "need 2 masons in Miyapur tomorrow at 900". Missing facts stay missing. */
export function readLabourRequest(text: string, today: string) {
  const skill = skillIn(text);
  const rate = Number(/(?:at|rs\.?|₹|@)\s*(\d{3,5})/i.exec(text)?.[1] ?? NaN);
  const positions = Number(/\b(\d{1,3})\s+(?!days?\b)(?=\p{L})/u.exec(text)?.[1] ?? 1);
  const date = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text)?.[1] ?? (/tomorrow|कल|రేపు/i.test(text) ? addDays(today, 1) : /today|आज|ఈరోజు/i.test(text) ? today : undefined);
  const area = /\b(?:in|near)\s+([A-Z][A-Za-z]+(?:\s[A-Z][A-Za-z]+)?)/.exec(text)?.[1];
  const days = Number(/\b(\d{1,2})\s*days?\b/i.exec(text)?.[1] ?? 1);
  return { skill, rate: Number.isFinite(rate) ? rate : undefined, positions, date, area, days };
}

const defaultItem: Record<string, string> = { cement: 'cement-and-binding-ppc-cement', steel: 'steel-tmt-bar-12-mm', sand: 'sand-river-sand', aggregate: 'aggregates-20-mm-aggregate', bricks: 'bricks-and-blocks-red-clay-brick', tiles: 'flooring-and-stone-vitrified-tiles', paint: 'paint-and-finishes-primer' };

const workersOpen = (e: Env) => e.c.db.list('user').filter((u) => u.profile && u.profile.searchable !== false && u.id !== e.c.user.id);
const busyOf = (e: Env, id: string) => e.c.db.list('booking').filter((b) => b.workerId === id && ['confirmed', 'started'].includes(b.state)).map((b) => { const j = e.c.db.get('job', b.jobId)!; return [j.date, addDays(j.date, j.days - 1)]; });
const myBookings = (e: Env) => e.c.db.list('booking').filter((b) => {
  const w = e.c.db.get('user', b.workerId);
  const row = e.c.db.get('team', `${e.c.user.id}_${b.workerId}`);
  return b.org === e.c.user.org || b.workerId === e.c.user.id || (row ? row.status === 'active' && row.delegate : w?.mastriId === e.c.user.id);
});
const minWage = (e: Env) => e.c.db.get('agentSettings', `as_${e.c.user.org}`)?.minWage as number | undefined;

type Run = (e: Env) => Out;
export interface Agent { id: number; roles: Role[]; project: boolean; what: string; run: Run }
const agent = (id: number, what: string, roles: Role[], run: (k: ReturnType<typeof kit>, e: Env) => Out, project = true): Agent =>
  ({ id, what, roles, project, run: (e) => run(kit(id, e), e) });

export const CHECKS: Agent[] = [
  agent(2, 'Checks the BOQ for duplicates, blanks and overrun of contract value', ALL, (k) => {
    const boq = k.here('boq'), seen = new Map<string, string>(), project = k.project();
    if (!boq.length) k.say('warn', 'No BOQ items yet', [], 'Add or import BOQ items');
    boq.forEach((i) => {
      const key = `${i.section}|${i.item}`.toLowerCase();
      if (seen.has(key)) k.say('warn', `Possible duplicate item: ${i.item}`, [`boq:${seen.get(key)}`, `boq:${i.id}`], 'Check and remove one', 0.8);
      seen.set(key, i.id);
      if (i.qty === 0 || i.rate === 0) k.say('warn', `Zero quantity or rate: ${i.item}`, [`boq:${i.id}`], 'Fill the missing figure');
    });
    const total = boqTotal(boq as any);
    if (total > project.value) k.say('alert', `BOQ Rs ${total} is above contract value Rs ${project.value}`, [`project:${project.id}`], 'Review estimate or contract');
    return k.done(`${boq.length} BOQ items checked`);
  }),
  agent(3, 'Checks tender margin, deadline and agreement with the BOQ', MONEY.concat('engineer'), (k) => {
    const boq = boqTotal(k.here('boq') as any);
    k.reg('tender').filter((x) => !['lost'].includes(x.status)).forEach((x) => {
      const src = [`tender:${x.id}`];
      const margin = x.price ? r2(((x.price - x.cost) / x.price) * 100) : 0;
      if (x.price < x.cost) k.say('alert', `${x.title}: price is below cost`, src, 'Re-price before submitting');
      else if (margin < 5) k.say('warn', `${x.title}: margin only ${margin}%`, src, 'Confirm the margin is intended');
      if (x.status === 'draft' && x.dueDate <= addDays(k.t, 3)) k.say(x.dueDate < k.t ? 'alert' : 'warn', `${x.title}: submission date ${x.dueDate}`, src, 'Finish and approve');
      if (boq && Math.abs(boq - x.cost) / Math.max(boq, 1) > 0.1) k.say('warn', `${x.title}: estimated cost Rs ${x.cost} differs from BOQ Rs ${boq} by more than 10%`, src, 'Reconcile estimate and BOQ', 0.7);
    });
    return k.done('Tenders checked: nothing to raise');
  }),
  agent(4, 'Finds late and slipping activities and drafts follow-ups', ALL, (k) => {
    const tasks = k.reg('task');
    if (!tasks.length) k.say('warn', 'No activities in the schedule', [], 'Add activities with dates');
    tasks.filter((x) => x.status !== 'done').forEach((x) => {
      const src = [`task:${x.id}`];
      const span = Math.max(1, (Date.parse(x.end) - Date.parse(x.start)) / 864e5);
      const gone = Math.min(100, Math.max(0, ((Date.parse(k.t) - Date.parse(x.start)) / 864e5 / span) * 100));
      if (x.end < k.t) { k.say('alert', `${x.name} is past its finish date ${x.end} at ${x.progress}%`, src, 'Agree a new date and recovery plan'); k.follow('site team', `${x.name} was due ${x.end} and is ${x.progress}% done. What is the new date?`, src); }
      else if (gone - x.progress > 15) k.say('warn', `${x.name}: ${Math.round(gone)}% of time gone, ${x.progress}% done`, src, 'Add labour or material, or re-plan', 0.8);
      const before = x.after && tasks.find((y) => y.name.toLowerCase() === String(x.after).toLowerCase());
      if (x.after && !before) k.say('warn', `${x.name}: "${x.after}" is not in the schedule`, src, 'Correct the dependency');
      else if (before && before.status !== 'done' && (x.status === 'ongoing' || x.start <= addDays(k.t, 7))) k.say('warn', `${x.name} depends on ${before.name}, which is not finished`, [...src, `task:${before.id}`], 'Re-sequence');
    });
    return k.done('Schedule: nothing late');
  }),
  agent(5, 'Controls drawing revisions', ALL, (k) => {
    const d = k.reg('drawing'), approved = d.filter((x) => x.status === 'approved');
    [...new Set(approved.map((x) => x.number))].forEach((n) => {
      const same = approved.filter((x) => x.number === n);
      if (same.length > 1) k.say('alert', `Drawing ${n} has ${same.length} approved revisions (${same.map((x) => x.revision).join(', ')})`, same.map((x) => `drawing:${x.id}`), 'Supersede the old revision before work continues');
    });
    d.filter((x) => x.status === 'received').forEach((x) => k.say('warn', `Drawing ${x.number} rev ${x.revision} is not yet approved for site`, [`drawing:${x.id}`], 'Review and approve'));
    if (!approved.length && k.reg('task').some((x) => x.status === 'ongoing')) k.say('warn', 'Work is under way with no approved drawing on record', [], 'Record the approved drawings', 0.7);
    return k.done(d.length ? 'Drawing revisions are consistent' : 'No drawings recorded');
  }),
  agent(6, 'Chases overdue RFIs and submittals', ALL, (k) => {
    k.reg('rfi').filter((x) => x.status === 'open' && x.due < k.t).forEach((x) => {
      k.say('alert', `${x.type} "${x.subject}" is overdue since ${x.due}`, [`rfi:${x.id}`], `Chase ${x.to}`);
      k.follow(x.to, `${x.type} "${x.subject}" needed an answer by ${x.due}. Please reply: ${x.detail}`, [`rfi:${x.id}`]);
    });
    return k.done('No overdue RFI or submittal');
  }),
  agent(7, 'Finds double marking and unusual overtime', ALL, (k, e) => {
    const att = k.all('attendance'), days = new Map<string, any[]>();
    att.forEach((a) => { const key = `${a.workerId}|${a.date}`; days.set(key, [...(days.get(key) ?? []), a]); });
    days.forEach((list) => {
      const units = list.reduce((s, a) => s + (a.status === 'present' ? 1 : a.status === 'half' ? 0.5 : 0), 0);
      if (units > 1 && list.some((a) => a.projectId === e.pid)) k.say('alert', `Worker marked for more than one full day on ${list[0].date}`, list.map((a) => `attendance:${a.id}`), 'Confirm with supervisors');
    });
    att.filter((a) => a.projectId === e.pid && a.ot > 4).forEach((a) => k.say('warn', `Overtime of ${a.ot} hours on ${a.date}`, [`attendance:${a.id}`], 'Check consent and safety', 0.9));
    return k.done('Attendance: nothing unusual');
  }),
  agent(8, 'Checks pending approvals, wage dues and the minimum wage you set', MONEY.concat('supervisor'), (k, e) => {
    const pending = k.here('attendance').filter((a) => !a.approved);
    if (pending.length) k.say('warn', `${pending.length} attendance records await approval`, pending.slice(0, 5).map((a) => `attendance:${a.id}`), 'Owner or manager to approve');
    const min = minWage(e);
    if (!min) k.say('warn', 'No minimum daily wage is set, so rates cannot be checked', [], 'Set it on the Agent centre screen');
    else k.all('worker').filter((w) => w.rate < min).forEach((w) => k.say('alert', `${w.name}'s rate Rs ${w.rate} is below your minimum Rs ${min}`, [`worker:${w.id}`], 'Correct the rate'));
    const due = r2(wagesSummary(e.c).reduce((s, w) => s + Math.max(0, w.due), 0));
    if (due > 0) k.say('warn', `Approved wages unpaid: Rs ${due}`, [], 'Arrange payment');
    return k.done('Wages: nothing pending');
  }),
  agent(9, 'Matches workers with work, for both sides', [...HIRE, 'worker'], (k, e) => {
    const jobs = e.c.db.list('job').filter((j) => j.open && !j.direct && j.date >= k.t);
    const live = e.c.db.list('booking').filter((b) => !['declined', 'cancelled'].includes(b.state));
    if (e.c.user.role === 'worker') {
      const p = e.c.user.profile;
      jobs.filter((j) => j.skill && p?.skills.includes(j.skill) && !live.some((b) => b.jobId === j.id && b.workerId === e.c.user.id))
        .sort((a, b) => b.rate - a.rate).slice(0, 3).forEach((j) => {
          k.say('warn', `${j.title} in ${j.area}, Rs ${j.rate}/day on ${j.date}`, [`job:${j.id}`], 'Apply if it suits you', j.area === p.area ? 0.9 : 0.6);
          k.propose({ title: `Apply for ${j.title}`, why: `Your skill ${j.skill} matches. Rs ${j.rate}/day, ${j.area}.`, roles: ['worker'], path: '/rozgar/apply', body: { jobId: j.id }, sources: [`job:${j.id}`], confidence: j.area === p.area ? 0.9 : 0.6 });
        });
      return k.done('No new matching work today');
    }
    jobs.filter((j) => j.org === e.c.user.org).forEach((j) => {
      const open = j.positions - live.filter((b) => b.jobId === j.id && !['applied', 'requested', 'waitlisted', 'no-show'].includes(b.state)).length;
      if (open <= 0) return;
      const ranked = matchFor(j as any, workersOpen(e).map((w) => ({ id: w.id, ...w.profile, busy: busyOf(e, w.id), passport: { days: 0 } })))
        .filter((m) => !live.some((b) => b.jobId === j.id && b.workerId === m.id)).slice(0, open);
      k.say('warn', `${j.title}: ${open} place(s) open, ${ranked.length} suitable worker(s) found`, [`job:${j.id}`], ranked.length ? 'Approve the requests below' : 'Widen the area or revise the rate', 0.8);
      ranked.forEach((m) => k.propose({ title: `Send work request to ${e.c.db.get('user', m.id)!.name} for ${j.title}`, why: `${m.reasons.join('. ')}. Asks Rs ${e.c.db.get('user', m.id)!.profile.rate}/day; job offers Rs ${j.rate}. The worker still has to accept.`, roles: HIRE, path: '/rozgar/request', body: { jobId: j.id, workerId: m.id }, sources: [`job:${j.id}`, `user:${m.id}`], confidence: 0.7 }));
    });
    return k.done('All posted work has people against it');
  }, false),
  agent(10, 'Turns a spoken or typed labour request into a job post (English; common Hindi and Telugu words)', HIRE, (k, e) => {
    const q = readLabourRequest(e.goal, k.t);
    if (!q.skill || !/need|want|hire|चाहिए|కావాలి/i.test(e.goal)) return k.done('No labour request in the instruction');
    const missing = ([['area', q.area], ['daily rate', q.rate], ['date', q.date]] as const).filter(([, v]) => !v).map(([n]) => n);
    if (missing.length) { k.say('warn', `Request for ${q.skill}: ${missing.join(', ')} not stated`, [], 'Say it, for example: need 2 masons in Miyapur tomorrow at 900', 0.4); return k.out; }
    k.say('warn', `Understood: ${q.positions} ${q.skill}(s), ${q.area}, ${q.date}, Rs ${q.rate}/day, ${q.days} day(s)`, [], 'Approve to post the work', 0.75);
    k.propose({ title: `Post work: ${q.positions} ${q.skill}(s) in ${q.area}`, why: `Read from your words: "${e.goal}"`, roles: HIRE, path: '/rozgar/jobs', body: { title: `${q.skill} work`, skill: q.skill, area: q.area, rate: q.rate, date: q.date, days: q.days, positions: q.positions }, sources: ['instruction'], confidence: 0.75 });
    return k.out;
  }, false),
  agent(11, 'Raises indents before stock runs out', [...SITE, 'storekeeper'], (k, e) => {
    const open = k.here('indent').filter((i) => ['submitted', 'approved'].includes(i.status));
    open.filter((i) => i.neededBy < k.t).forEach((i) => k.say('warn', `Indent ${i.no} is past its needed-by date ${i.neededBy}`, [`indent:${i.id}`], 'Follow up with the supplier or approver'));
    storeForecast(e.c, e.pid).filter((x) => x.order > 0).forEach((x) => {
      const setup = e.c.db.get('storeSetup', `st_${e.pid}`);
      const used = k.here('move').flatMap((m) => m.lines).find((l: any) => l.itemId === x.key || MATERIALS.find((m) => m.id === l.itemId)?.norm === x.key);
      const itemId = used?.itemId ?? (defaultItem[x.key] ?? x.key);
      if (open.some((i) => i.lines.some((l: any) => l.itemId === itemId))) return;
      const neededBy = addDays(k.t, Math.max(0, Math.min(x.daysLeft ?? 0, setup?.leadDays ?? 7)));
      k.say('warn', `${x.label}: no open indent, about ${x.order} ${x.unit} needed`, [`stores:${e.pid}:${x.key}`], 'Approve the indent below', x.confidence);
      k.propose({ title: `Raise indent: ${x.order} ${x.unit} ${x.label}`, why: x.notes.join(' ') || 'Stock is running low.', roles: [...SITE, 'storekeeper'], path: `/stores/${e.pid}/indent`, body: { lines: [{ itemId, qty: x.order }], neededBy, note: 'Proposed by the procurement agent' }, sources: [`stores:${e.pid}:${x.key}`], confidence: x.confidence });
    });
    return k.done('Indents: nothing to raise');
  }),
  agent(12, 'Levels quotations like for like and proposes an order', ALL, (k, e) => {
    const quotes = k.reg('quote').filter((q) => q.status === 'received');
    [...new Set(quotes.map((q) => q.enquiry))].forEach((name) => {
      const all = quotes.filter((q) => q.enquiry === name), valid = all.filter((q) => q.validTill >= k.t);
      const src = all.map((q) => `quote:${q.id}`);
      all.filter((q) => q.validTill < k.t).forEach((q) => k.say('warn', `${name}: ${q.vendor}'s quotation expired on ${q.validTill}`, [`quote:${q.id}`], 'Ask for a fresh validity'));
      const level = levelBids(valid.map((q) => ({ vendor: q.vendor, amount: q.amount, leadDays: q.leadDays, exclusions: q.leftOut ? [{ item: q.leftOut, cost: q.leftOutCost === '' ? null : q.leftOutCost }] : [] })));
      if (level.needsHuman) { k.say('warn', `${name}: cannot compare yet (${valid.length < 2 ? 'fewer than two valid quotations' : 'something left out is not priced'})`, src, 'Get another quotation or price the missing item', 0.6); return; }
      const best = level.rows[0], second = level.rows[1];
      const vendor = k.all('vendor').find((v) => v.name.toLowerCase() === best.vendor.toLowerCase());
      const check = vendor?.verdict ?? 'not assessed';
      k.say(check === 'pass' ? 'warn' : 'alert', `${name}: lowest like for like is ${best.vendor} at Rs ${best.levelled} (next Rs ${second.levelled}); vendor check: ${check}`, src, check === 'pass' ? 'Approve the order below' : 'Complete the vendor check before ordering', check === 'pass' ? 0.9 : 0.4);
      if (check === 'pass' && !k.reg('po').some((p) => p.enquiry === name && p.status !== 'cancelled'))
        k.propose({ title: `Draft purchase order: ${name} to ${best.vendor}, Rs ${best.amount}`, why: `Lowest of ${valid.length} after adding left-out items (Rs ${best.levelled}). Vendor passed all five checks.`, roles: ['owner', 'manager'], path: `/reg/po/${e.pid}`, body: { enquiry: name, vendor: best.vendor, amount: best.amount, due: addDays(k.t, valid.find((q) => q.vendor === best.vendor)!.leadDays) }, sources: src, confidence: 0.9 });
    });
    return k.done('No quotations awaiting comparison');
  }),
  agent(13, 'Checks vendors behind quotations and work orders', ALL, (k) => {
    const vendors = k.all('vendor');
    const names = new Set([...k.reg('quote'), ...k.reg('subcontract'), ...k.reg('po')].map((x) => x.vendor));
    names.forEach((n) => {
      const v = vendors.find((x) => x.name.toLowerCase() === String(n).toLowerCase());
      if (!v) k.say('warn', `${n} has not been pre-qualified`, [], 'Check licence, tax, safety, finance and legal');
      else if (v.verdict !== 'pass') k.say(v.verdict === 'fail' ? 'alert' : 'warn', `${n}: vendor check result is ${v.verdict}`, [`vendor:${v.id}`], 'Do not order until resolved');
    });
    return k.done('Vendors in use have passed their checks');
  }),
  agent(14, 'Watches stock, confirmations and deliveries', ALL, (k, e) => {
    storeForecast(e.c, e.pid).filter((x) => x.level !== 'ok').forEach((x) =>
      k.say(x.level as 'warn' | 'alert', `${x.label}: ${x.notes.join(' ')}`, [`stores:${e.pid}:${x.key}`], x.order ? `Raise an indent for about ${x.order} ${x.unit}` : 'Check the stock register', x.confidence));
    const waiting = k.here('move').filter((m) => m.status === 'pending');
    if (waiting.length) k.say('warn', `${waiting.length} stock entries await both confirmations`, waiting.slice(0, 5).map((m) => `move:${m.id}`), 'Store in-charge and manager to confirm');
    k.reg('po').filter((p) => p.status === 'issued' && p.due < k.t).forEach((p) => {
      k.say('alert', `Delivery of ${p.enquiry} from ${p.vendor} is late (due ${p.due})`, [`po:${p.id}`], 'Chase the vendor');
      k.follow(p.vendor, `Order for ${p.enquiry} was due on ${p.due} and has not arrived. Give the despatch date and vehicle number.`, [`po:${p.id}`]);
    });
    k.here('indent').filter((i) => i.status === 'approved' && i.lines.some((l: any) => l.received > 0 && l.received < l.approvedQty)).forEach((i) => {
      const short = i.lines.filter((l: any) => l.received < l.approvedQty).map((l: any) => `${l.name} short ${r2(l.approvedQty - l.received)} ${l.unit}`).join('; ');
      k.say('alert', `Indent ${i.no}: short delivery (${short})`, [`indent:${i.id}`], 'Claim the balance');
      k.follow('supplier', `Against indent ${i.no}: ${short}. Please send the balance and a revised challan.`, [`indent:${i.id}`]);
    });
    return k.done('Stock and deliveries in order');
  }),
  agent(15, 'Spots breakdowns and abnormal diesel use', ALL, (k) => {
    const logs = k.reg('equipment');
    logs.filter((x) => x.condition !== 'Working' && x.status === 'logged').forEach((x) => k.say(x.condition === 'Breakdown' ? 'alert' : 'warn', `${x.machine}: ${x.condition} on ${x.date}`, [`equipment:${x.id}`], 'Arrange repair'));
    [...new Set(logs.map((x) => x.machine))].forEach((m) => {
      const l = logs.filter((x) => x.machine === m && x.hours > 0).sort((a, b) => b.date.localeCompare(a.date));
      if (l.length < 3) return;
      const rest = l.slice(1), usual = rest.reduce((s, x) => s + x.fuel, 0) / rest.reduce((s, x) => s + x.hours, 0), now = l[0].fuel / l[0].hours;
      if (usual > 0 && now > usual * 1.3) k.say('alert', `${m}: ${r2(now)} litres an hour against a usual ${r2(usual)}`, l.slice(0, 4).map((x) => `equipment:${x.id}`), 'Check for leak, idling or pilferage', 0.7);
    });
    return k.done(logs.length ? 'Equipment: nothing unusual' : 'No equipment logs');
  }),
  agent(16, 'Drafts today\'s daily report from the records', SITE, (k, e) => {
    if (k.here('dpr').some((x) => x.date === k.t)) return k.done('Today\'s daily report is in');
    const present = k.here('attendance').filter((a) => a.date === k.t && a.status !== 'absent').length;
    const moves = k.here('move').filter((m) => m.date === k.t && m.status === 'confirmed').flatMap((m) => m.lines.map((l: any) => `${m.type} ${l.qty} ${l.unit} ${l.name}`));
    const tasks = k.reg('task').filter((x) => x.status === 'ongoing').map((x) => `${x.name} ${x.progress}%`);
    const safety = k.reg('safety').filter((x) => x.date === k.t).map((x) => `${x.type}: ${x.detail}`);
    if (!present && !moves.length && !tasks.length) { k.say('warn', 'No daily report today and nothing recorded to draft it from', [], 'Write the report'); return k.out; }
    const note = [`Workers present: ${present}.`, tasks.length && `Work in progress: ${tasks.join(', ')}.`, moves.length && `Material: ${moves.join('; ')}.`, safety.length && `Safety: ${safety.join('; ')}.`].filter(Boolean).join(' ');
    k.say('warn', 'No daily report yet today', [], 'Approve the draft below, after reading it', 0.8);
    k.propose({ title: `Save daily report for ${k.t}`, why: note, roles: SITE, path: `/dpr/${e.pid}`, body: { date: k.t, note }, sources: ['attendance', 'stock register', 'schedule'], confidence: 0.8 });
    return k.out;
  }),
  agent(17, 'Follows failed checks until someone else verifies the fix', ALL, (k) => {
    k.reg('quality').filter((x) => x.result === 'Fail' && x.status !== 'verified').forEach((x) =>
      k.say(x.status === 'open' ? 'alert' : 'warn', `${x.area}: ${x.check} failed, ${x.status === 'open' ? 'not fixed' : 'fixed but not verified'}`, [`quality:${x.id}`], x.status === 'open' ? 'Fix the defect' : 'Verify the fix'));
    return k.done('No open quality failure');
  }),
  agent(18, 'Watches incidents, heat and toolbox talks', ALL, (k) => {
    const s = k.reg('safety');
    s.filter((x) => x.status === 'open' && ['Incident', 'Near miss'].includes(x.type)).forEach((x) => k.say(x.severity === 'High' ? 'alert' : 'warn', `Open ${x.type.toLowerCase()}: ${x.detail}`, [`safety:${x.id}`], 'Act and close with a note'));
    s.filter((x) => x.date === k.t && x.tempC >= 40).forEach((x) => k.say('alert', `Heat: ${x.tempC}°C recorded today`, [`safety:${x.id}`], 'Add shade, water and rest breaks; avoid noon work'));
    const working = k.here('attendance').some((a) => a.date >= addDays(k.t, -7) && a.status !== 'absent');
    if (working && !s.some((x) => x.type === 'Toolbox talk' && x.date >= addDays(k.t, -7))) { k.say('warn', 'People are working and no toolbox talk is recorded in 7 days', [], 'Hold one and record it'); k.follow('site supervisor', 'Hold a toolbox talk before work tomorrow and record it under Safety.', []); }
    return k.done('Safety: nothing open');
  }),
  agent(19, 'Compares progress with billing and proposes a draft bill', MONEY, (k, e) => {
    const project = k.project(), tasks = k.reg('task'), billed = k.here('bill').reduce((m, b) => Math.max(m, b.workToDate), 0);
    k.reg('subcontract').filter((x) => Number(x.billed || 0) > x.value).forEach((x) => k.say('alert', `${x.vendor}: billed Rs ${x.billed} exceeds order Rs ${x.value}`, [`subcontract:${x.id}`], 'Stop payment and check'));
    if (!tasks.length) { k.say('warn', 'No schedule progress, so unbilled work cannot be estimated', [], 'Record activity progress'); return k.out; }
    const progress = tasks.reduce((s, x) => s + Number(x.progress), 0) / tasks.length;
    const value = Math.round((project.value * progress) / 100);
    if (value - billed > project.value * 0.05) {
      k.say('warn', `About Rs ${value - billed} of work may be unbilled (progress ${r2(progress)}%)`, tasks.map((x) => `task:${x.id}`).slice(0, 5), 'Measure the work before billing', 0.5);
      k.propose({ title: `Draft running bill up to Rs ${value}`, why: 'Estimated from activity progress, NOT from measurement. Check the measurement book before approving.', roles: ['owner', 'accountant'], path: `/bills/${e.pid}`, body: { workToDate: value, retentionPct: 5 }, sources: ['schedule progress'], confidence: 0.5 });
    }
    return k.done('Billing is in step with progress');
  }),
  agent(20, 'Looks 90 days ahead at cash', MONEY, (k, e) => {
    const f = cashFlow(e.c, e.pid);
    f.windows.filter((w) => w.net < 0).slice(0, 1).forEach((w) => k.say('alert', `Cash short by Rs ${-w.net} within ${w.days} days`, ['cash plan', 'wages due'], 'Bring receipts forward or move payments', 0.7));
    k.reg('cash').filter((x) => x.status === 'expected' && x.due < k.t).forEach((x) => k.say('warn', `${x.direction} of Rs ${x.amount} (${x.party}) was expected ${x.due}`, [`cash:${x.id}`], 'Settle or re-date'));
    if (!k.reg('cash').length) k.say('warn', 'No expected receipts or payments entered', [], 'Add them for a forecast');
    return k.done('Cash plan is positive for 90 days');
  }),
  agent(21, 'Tracks expiring licences and handover gaps', ALL, (k) => {
    k.reg('compliance').filter((x) => x.status === 'valid' && x.validTill <= addDays(k.t, 30)).forEach((x) => k.say(x.validTill < k.t ? 'alert' : 'warn', `${x.item} ${x.validTill < k.t ? 'expired' : 'expires'} on ${x.validTill}`, [`compliance:${x.id}`], 'Renew'));
    const pending = k.reg('handover').filter((x) => x.status !== 'accepted');
    if (pending.length && k.project().end <= addDays(k.t, 30)) k.say('warn', `${pending.length} handover item(s) open and the project ends ${k.project().end}`, pending.map((x) => `handover:${x.id}`).slice(0, 5), 'Close them');
    return k.done('Compliance: nothing expiring in 30 days');
  }),
  agent(23, 'Plans labour from the schedule and drafts job posts', HIRE, (k, e) => {
    const project = k.project();
    k.reg('task').filter((x) => x.status !== 'done' && x.start <= addDays(k.t, 14) && x.end >= k.t).forEach((x) => {
      const skill = skillIn(x.name);
      if (!skill || k.all('worker').some((w) => w.skill === skill) || e.c.db.list('job', e.c.user.org).some((j) => j.open && j.skill === skill && j.date >= k.t)) return;
      const rates = workersOpen(e).filter((w) => w.profile.skills.includes(skill)).map((w) => w.profile.rate).sort((a, b) => a - b);
      k.say('warn', `${x.name} needs a ${skill}: none in your workforce and no post open`, [`task:${x.id}`], rates.length ? 'Approve the job post below' : 'Post the work with your own rate', 0.6);
      if (rates.length) k.propose({ title: `Post work for a ${skill} (${x.name})`, why: `Rate is the middle of ${rates.length} registered ${skill}(s). Check it before approving.`, roles: HIRE, path: '/rozgar/jobs', body: { title: x.name, skill, area: project.site, rate: Math.max(rates[Math.floor(rates.length / 2)], minWage(e) ?? 0), date: x.start > k.t ? x.start : k.t, days: 1, positions: 1, projectId: e.pid }, sources: [`task:${x.id}`], confidence: 0.6 });
    });
    return k.done('Upcoming activities have people or a post open');
  }),
  agent(24, 'Keeps bookings moving: replies, start, completion and payment', [...HIRE, 'worker'], (k, e) => {
    myBookings(e).forEach((b) => {
      const job = e.c.db.get('job', b.jobId)!, w = e.c.db.get('user', b.workerId)!, src = [`booking:${b.id}`];
      const worker = e.c.user.role === 'worker';
      if (['requested', 'applied'].includes(b.state) && job.date >= k.t) k.say('warn', `${job.title}: waiting for ${b.state === 'requested' ? w.name : 'the hirer'} to answer`, src, 'Remind them', 0.9);
      if (b.state === 'confirmed' && job.date < k.t) k.say('alert', `${job.title}: ${w.name} has not started (date ${job.date})`, src, 'Mark no-show or agree a new date');
      if (b.state === 'completed') k.say('alert', `${job.title}: work done, ${worker ? 'payment not yet recorded' : `pay ${w.name}`}`, src, 'Record the payment');
      if (b.state === 'paid') k.say('warn', `${job.title}: worker has not confirmed receiving the money`, src, 'Ask the worker to confirm');
    });
    e.c.db.list('complaint').filter((x) => x.status === 'open' && (x.by === e.c.user.id || x.org === e.c.user.org)).forEach((x) => k.say('alert', `Complaint open, answer due ${String(x.due).slice(0, 10)}`, [`complaint:${x.id}`], 'Resolve it'));
    return k.done('Bookings are up to date');
  }, false),
  agent(25, 'Checks offered rates against the minimum wage you set', HIRE, (k, e) => {
    const min = minWage(e);
    if (!min) { k.say('warn', 'No minimum daily wage set', [], 'Set it on the Agent centre screen'); return k.out; }
    e.c.db.list('job', e.c.user.org).filter((j) => j.open && j.rate < min).forEach((j) => k.say('alert', `${j.title} offers Rs ${j.rate}, below your minimum Rs ${min}`, [`job:${j.id}`], 'Raise the rate'));
    return k.done(`All your open posts pay at least Rs ${min}`);
  }, false),
  agent(22, 'Recomputes figures independently', ALL, (k, e) => {
    const att = k.here('attendance');
    let errors = 0;
    const bad = (t: string, s: string[], a = 'Investigate') => { errors++; k.say('alert', t, s, a); };
    att.forEach((a) => { if (wageFor(a.rate, a.status, a.late, a.ot) !== a.wage) bad('Stored wage does not match recomputation', [`attendance:${a.id}`]); });
    wagesSummary(e.c).filter((w) => w.due < 0).forEach((w) => bad(`${w.name} has been paid more than approved wages`, [`worker:${w.workerId}`], 'Reconcile payments'));
    k.all('entry').filter((x) => !checkEntry(x.lines).ok).forEach((x) => bad('Unbalanced ledger entry', [`entry:${x.id}`]));
    k.here('bill').forEach((b) => { if (raBill(b.workToDate, b.previous, (b.retention / b.current) * 100, b.advanceRecovery).net !== b.net) bad(`Bill ${b.number} arithmetic mismatch`, [`bill:${b.id}`]); });
    k.here('move').filter((m) => m.status === 'confirmed' && !m.restored && new Set(m.confirmed).size < 2).forEach((m) => bad(`Stock entry ${m.no} is confirmed without two persons`, [`move:${m.id}`]));
    k.all('proposal').filter((p) => p.status === 'done' && !p.decidedBy).forEach((p) => bad('An agent action ran without a named approver', [`proposal:${p.id}`]));
    if (!errors) k.say('ok', `Rechecked ${att.length} attendance records, payments, ledger, bills, stock confirmations and agent actions: no mismatch`, [`project:${e.pid}`]);
    return k.out;
  }),
];

export const BY_ID = Object.fromEntries(CHECKS.map((a) => [a.id, a]));
export const nameOf = (id: number) => AGENTS.find((a) => a.id === id)!.name;
export const describeAgents = () => AGENTS.map((a) => {
  const g = GROUPS.find((x) => x.agents.includes(a.id))!;
  return { id: a.id, name: a.name, group: g.name, modules: g.modules.map((n) => MODULES[n - 1].name), what: a.id === 1 ? 'Plans a job, calls the other agents and sums up' : BY_ID[a.id].what, status: a.status,
    needsProject: a.id === 1 ? false : BY_ID[a.id].project };
});

