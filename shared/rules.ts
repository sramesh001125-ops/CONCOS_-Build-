// Pure business rules. Money is rounded to 2 decimals. No I/O here.
export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export type AttStatus = 'present' | 'half' | 'absent';
export function wageFor(dailyRate: number, status: AttStatus, lateHours = 0, otHours = 0, otMultiplier = 2) {
  if (!(dailyRate >= 0) || lateHours < 0 || otHours < 0 || lateHours > 8 || otHours > 12) throw new Error('Invalid rate or hours');
  if (status === 'absent') return 0;
  const hourly = dailyRate / 8;
  const base = status === 'half' ? dailyRate / 2 : dailyRate;
  return r2(Math.max(0, base - lateHours * hourly) + otHours * hourly * otMultiplier);
}

export const boqTotal = (items: { qty: number; rate: number }[]) => r2(items.reduce((s, i) => s + r2(i.qty * i.rate), 0));

export const orderQty = (required: number, onHand: number, inTransit: number) => Math.max(0, r2(required - onHand - inTransit));

export interface Bid { vendor: string; amount: number; exclusions: { item: string; cost: number | null }[]; leadDays?: number }
export function levelBids(bids: Bid[]) {
  const rows = bids.map((b) => {
    const unpriced = b.exclusions.filter((e) => e.cost === null).map((e) => e.item);
    const levelled = r2(b.amount + b.exclusions.reduce((s, e) => s + (e.cost ?? 0), 0));
    return { ...b, levelled, unpriced };
  }).sort((a, b) => a.levelled - b.levelled);
  const needsHuman = rows.length < 2 || rows.some((x) => x.unpriced.length > 0);
  return { rows, lowest: rows[0]?.vendor ?? null, needsHuman };
}

export function raBill(workToDate: number, previouslyBilled: number, retentionPct: number, advanceRecovery = 0) {
  if (workToDate < previouslyBilled) throw new Error('Work to date cannot be less than previously billed');
  if (retentionPct < 0 || retentionPct > 100 || advanceRecovery < 0) throw new Error('Invalid retention or advance');
  const current = r2(workToDate - previouslyBilled);
  const retention = r2((current * retentionPct) / 100);
  const net = r2(current - retention - advanceRecovery);
  if (net < 0) throw new Error('Deductions exceed the current bill');
  return { current, retention, advanceRecovery, net };
}

export function checkMilestones(m: { name: string; pct: number }[]) {
  const total = r2(m.reduce((s, x) => s + x.pct, 0));
  return { total, ok: total === 100 && m.every((x) => x.pct > 0) };
}

export function checkEntry(lines: { account: string; debit: number; credit: number }[]) {
  const dr = r2(lines.reduce((s, l) => s + l.debit, 0));
  const cr = r2(lines.reduce((s, l) => s + l.credit, 0));
  const ok = lines.length >= 2 && dr === cr && dr > 0 &&
    lines.every((l) => l.account && l.debit >= 0 && l.credit >= 0 && (l.debit === 0) !== (l.credit === 0));
  return { dr, cr, ok };
}

export interface Candidate { id: string; skills: string[]; area: string; rate: number; available: boolean; daysWorked: number }
// Never uses religion, caste, gender or age.
export function matchWorkers(job: { skill: string; area: string; rate: number }, workers: Candidate[]) {
  const norm = (s: string) => s.trim().toLowerCase();
  return workers.filter((w) => w.available && w.skills.map(norm).includes(norm(job.skill))).map((w) => {
    const reasons = [`Has skill: ${job.skill}`];
    let score = 50;
    if (norm(w.area) === norm(job.area)) { score += 30; reasons.push('Same area'); }
    if (w.rate <= job.rate) { score += 15; reasons.push('Expected rate is within offer'); } else reasons.push('Expected rate is above offer');
    if (w.daysWorked === 0) { score += 5; reasons.push('New worker: fair-chance boost'); }
    return { id: w.id, score, reasons };
  }).sort((a, b) => b.score - a.score);
}
