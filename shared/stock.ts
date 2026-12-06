// Pure stock rules: balances, daily register and the "how long will it last" forecast.
import { r2 } from './rules.ts';
import { NORMS, type Material, type Norm } from './materials.ts';

export type MoveType = 'opening' | 'receipt' | 'issue' | 'return' | 'adjust';
export interface Move { type: MoveType; date: string; status: string; lines: { itemId: string; qty: number }[] }

export const signed = (type: MoveType, qty: number) => (type === 'issue' ? -qty : qty);
const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86400000;
export const addDays = (d: string, n: number) => new Date((day(d) + n) * 86400000).toISOString().slice(0, 10);

const entries = (moves: Move[], itemId: string, statuses = ['confirmed']) =>
  moves.filter((m) => statuses.includes(m.status)).flatMap((m) => m.lines.filter((l) => l.itemId === itemId).map((l) => ({ type: m.type, date: m.date, qty: l.qty })));

export const balance = (moves: Move[], itemId: string, upto = '9999-12-31') =>
  r2(entries(moves, itemId).filter((e) => e.date <= upto).reduce((s, e) => s + signed(e.type, e.qty), 0));

/** The largest quantity that can leave stock on `date` without any day going negative. Pending outgoing entries are held back. */
export function available(moves: Move[], itemId: string, date: string) {
  const list = [...entries(moves, itemId), ...entries(moves, itemId, ['pending']).filter((e) => signed(e.type, e.qty) < 0)];
  const days = [...new Set([date, ...list.map((e) => e.date).filter((d) => d >= date)])];
  return r2(Math.min(...days.map((d) => list.filter((e) => e.date <= d).reduce((s, e) => s + signed(e.type, e.qty), 0))));
}

export function register(moves: Move[], itemId: string, date: string) {
  const on = entries(moves, itemId).filter((e) => e.date === date);
  const sum = (...t: MoveType[]) => r2(on.filter((e) => t.includes(e.type)).reduce((s, e) => s + e.qty, 0));
  const opening = balance(moves, itemId, addDays(date, -1));
  return { opening, received: sum('receipt', 'opening'), issued: sum('issue'), returned: sum('return'), adjusted: sum('adjust'), closing: balance(moves, itemId, date) };
}

/** Date of the oldest receipt still unused, assuming first in, first out. */
export function oldestStockDate(moves: Move[], itemId: string): string | null {
  const list = entries(moves, itemId).sort((a, b) => a.date.localeCompare(b.date));
  let left = balance(moves, itemId);
  for (const e of [...list].reverse()) {
    if (signed(e.type, e.qty) <= 0 || e.type === 'return') continue;
    left -= e.qty;
    if (left <= 0) return e.date;
  }
  return list[0]?.date ?? null;
}

export interface Forecast {
  key: string; label: string; unit: string; onHand: number; used: number; totalNeed: number | null; remaining: number | null;
  perDay: number; basis: 'recent use' | 'building size' | 'none'; daysLeft: number | null; runsOut: string | null; order: number;
  level: 'ok' | 'warn' | 'alert'; notes: string[]; confidence: number; safety: number; itemIds: string[];
}

export interface ForecastInput {
  moves: Move[]; items: Material[]; today: string; projectEnd: string; areaSqft: number; leadDays: number; progress: number;
  norms: Partial<Record<Norm, number>>; minLevels: Record<string, number>;
}

export function forecast(f: ForecastInput): Forecast[] {
  const moved = new Set(f.moves.filter((m) => m.status === 'confirmed').flatMap((m) => m.lines.map((l) => l.itemId)));
  const groups = new Map<string, { label: string; unit: string; norm?: Norm; ids: string[] }>();
  if (f.areaSqft > 0) for (const [k, n] of Object.entries(NORMS)) groups.set(k, { label: n.label, unit: n.unit, norm: k as Norm, ids: [] });
  for (const m of f.items) {
    const fits = m.norm && groups.has(m.norm) && NORMS[m.norm].unit === m.unit;
    if (fits) groups.get(m.norm!)!.ids.push(m.id);
    else if (moved.has(m.id) || f.minLevels[m.id]) groups.set(m.id, { label: m.name, unit: m.unit, ids: [m.id] });
  }
  const from = addDays(f.today, -13);
  const min0 = (ids: string[]) => ids.reduce((s, id) => s + (f.minLevels[id] ?? 0), 0);
  return [...groups].map(([key, g]) => {
    const all = g.ids.flatMap((id) => entries(f.moves, id));
    const onHand = r2(g.ids.reduce((s, id) => s + balance(f.moves, id), 0));
    const netUse = (list: typeof all) => r2(list.reduce((s, e) => s + (e.type === 'issue' ? e.qty : e.type === 'return' ? -e.qty : 0), 0));
    const used = netUse(all);
    const totalNeed = g.norm ? r2(f.areaSqft * (f.norms[g.norm] ?? NORMS[g.norm].perSqft)) : null;
    const remaining = totalNeed === null ? null : r2(Math.max(0, totalNeed - used));
    const recent = all.filter((e) => e.date >= from && e.date <= f.today);
    const issueDays = [...new Set(recent.filter((e) => e.type === 'issue').map((e) => e.date))].sort();
    let perDay = 0, basis: Forecast['basis'] = 'none', confidence = 0.3;
    if (issueDays.length >= 3) { perDay = netUse(recent) / (day(f.today) - day(issueDays[0]) + 1); basis = 'recent use'; confidence = issueDays.length >= 7 ? 0.8 : 0.6; }
    else if (remaining !== null && remaining > 0 && f.projectEnd > f.today) { perDay = remaining / (day(f.projectEnd) - day(f.today)); basis = 'building size'; confidence = 0.4; }
    perDay = r2(Math.max(0, perDay));
    const daysLeft = perDay > 0 ? Math.floor(onHand / perDay) : null;
    const notes: string[] = [];
    let level: Forecast['level'] = 'ok';
    const raise = (l: 'warn' | 'alert') => { if (level !== 'alert') level = l; };
    let order = 0;
    if ((all.length > 0 || min0(g.ids) > 0) && daysLeft !== null && daysLeft <= f.leadDays + 3) {
      raise(daysLeft <= f.leadDays ? 'alert' : 'warn');
      const want = perDay * (f.leadDays + 14) - onHand;
      order = Math.ceil(Math.max(0, remaining === null ? want : Math.min(want, remaining - onHand)));
      notes.push(`Stock lasts about ${daysLeft} day(s); supply takes ${f.leadDays}.`);
    }
    const min = min0(g.ids);
    if (min > 0 && onHand < min) { raise('warn'); order = Math.max(order, Math.ceil(min - onHand)); notes.push(`Below the minimum level of ${min} ${g.unit}.`); }
    if (totalNeed !== null && f.progress > 0) {
      const expected = (totalNeed * f.progress) / 100;
      const extra = expected > 0 ? ((used - expected) / expected) * 100 : 0;
      if (extra > 2) { raise(extra > 5 ? 'alert' : 'warn'); notes.push(`Used ${r2(extra)}% more than expected at ${f.progress}% progress. Check wastage, records and the norm.`); }
    }
    if (totalNeed !== null && used > totalNeed) { raise('alert'); notes.push('Used more than the whole-building estimate.'); }
    if (g.norm === 'cement' && g.ids.some((id) => balance(f.moves, id) > 0 && (oldestStockDate(f.moves, id) ?? f.today) < addDays(f.today, -90))) {
      raise('warn'); notes.push('Some cement is over 90 days old. Test it and use the oldest first.');
    }
    return { key, label: g.label, unit: g.unit, onHand, used, totalNeed, remaining, perDay, basis, daysLeft,
      runsOut: daysLeft === null ? null : addDays(f.today, daysLeft), order, level, notes, confidence, safety: min, itemIds: g.ids } satisfies Forecast;
  });
}
