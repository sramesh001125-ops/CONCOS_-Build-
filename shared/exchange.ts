// Workforce Exchange: places, distance, search filters and explained matching. Pure functions, used by server and screens.
// Never uses religion, caste, ethnicity, gender or age.
import { r2 } from './rules.ts';

export const WORK_TYPES = ['day', 'multi-day', 'weekly', 'monthly', 'piece-rate', 'contract', 'permanent', 'repair'];
export const WAGE_UNITS = ['day', 'week', 'month', 'piece'];
export const LEVELS = ['Helper', 'Semi-skilled', 'Skilled', 'Highly skilled'];
export const EMPLOYERS = ['Construction company', 'Contractor', 'Subcontractor', 'Industry', 'Individual'];
export const TRAVEL = ['Local only', 'Can travel', 'Can relocate'];

// Approximate centre of each locality or town. Distances are straight lines between these points, not road distances.
const PLACES: Record<string, [number, number]> = {
  Miyapur: [17.497, 78.357], Kukatpally: [17.485, 78.411], Gachibowli: [17.440, 78.348], Kondapur: [17.464, 78.357], Madhapur: [17.449, 78.391],
  Ameerpet: [17.437, 78.448], Secunderabad: [17.439, 78.498], Uppal: [17.401, 78.560], 'LB Nagar': [17.346, 78.552], Dilsukhnagar: [17.369, 78.526],
  Mehdipatnam: [17.396, 78.440], Attapur: [17.366, 78.430], Shamshabad: [17.260, 78.398], Kompally: [17.538, 78.485], Alwal: [17.502, 78.508],
  Manikonda: [17.402, 78.377], Patancheru: [17.533, 78.264], Lingampally: [17.494, 78.317], Nizampet: [17.518, 78.389], Bachupally: [17.545, 78.380],
  'Banjara Hills': [17.415, 78.435], 'Jubilee Hills': [17.431, 78.407], Begumpet: [17.444, 78.463], Medchal: [17.630, 78.481], Ghatkesar: [17.449, 78.685],
  Hyderabad: [17.385, 78.487], Warangal: [17.969, 79.594], Karimnagar: [18.438, 79.129], Nizamabad: [18.672, 78.094], Vijayawada: [16.506, 80.648],
  Visakhapatnam: [17.687, 83.218], Bengaluru: [12.972, 77.595], Chennai: [13.083, 80.270], Mumbai: [19.076, 72.878], Pune: [18.520, 73.857],
};
export const PLACE_NAMES = Object.keys(PLACES).sort();
const placeOf = (name: string) => PLACES[PLACE_NAMES.find((p) => p.toLowerCase() === String(name ?? '').trim().toLowerCase()) ?? ''];
/** Straight-line kilometres, or null when either place is not in the list. */
export function distanceKm(a: string, b: string): number | null {
  if (a && b && a.trim().toLowerCase() === b.trim().toLowerCase()) return 0;
  const x = placeOf(a), y = placeOf(b);
  if (!x || !y) return null;
  const rad = Math.PI / 180, dLat = (y[0] - x[0]) * rad, dLon = (y[1] - x[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(x[0] * rad) * Math.cos(y[0] * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(h)));
}
/** A day figure used only to compare wages stated per day, week or month. Piece rates cannot be compared. */
export const dayRate = (wage: number, unit: string) => (unit === 'week' ? r2(wage / 6) : unit === 'month' ? r2(wage / 26) : wage);
export const endOf = (from: string, days: number) => new Date(Date.parse(from + 'T00:00:00Z') + (days - 1) * 86400e3).toISOString().slice(0, 10);
export const overlaps = (a1: string, a2: string, b1: string, b2: string) => a1 <= b2 && b1 <= a2;
export const list = (v: unknown): string[] => (Array.isArray(v) ? v : String(v ?? '').split(',')).map((x) => String(x).trim()).filter(Boolean);
const has = (q: string | undefined, ...parts: unknown[]) => String(q ?? '').trim().toLowerCase().split(/\s+/).every((w) => parts.join(' ').toLowerCase().includes(w));

export const DAY_STATUS = ['today', 'tomorrow', 'week', 'from', 'working', 'unavailable'] as const;
export const DAY_LABEL: Record<string, string> = { today: 'Available today', tomorrow: 'Available tomorrow', week: 'Available this week', from: 'Available from a date', working: 'Currently working', unavailable: 'Temporarily unavailable' };
const addDay = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export interface DayRecord { status: string; from: string; until: string; hours: string; addaId: string; updatedAt: string; expiresAt: string }
/** When a daily availability statement stops counting. `hour` is the India-time hour at which a day closes. */
export function dayWindow(status: string, today: string, start: string, now: Date, hour = 20) {
  const from = status === 'tomorrow' ? addDay(today, 1) : status === 'from' ? start : today;
  const until = status === 'week' ? addDay(today, 6) : status === 'from' ? addDay(from, 13) : from;
  const close = (d: string, h: string) => new Date(`${d}T${h}:00+05:30`).toISOString();
  let expiresAt = close(until, `${String(hour).padStart(2, '0')}:00`);
  if (expiresAt <= now.toISOString()) expiresAt = close(until, '23:59');
  return { from, until, expiresAt };
}
/** The statement only if it has not expired. */
export const freshDay = (d: DayRecord | undefined, now = new Date()) => (d && d.expiresAt > now.toISOString() ? d : null);
/** Stated available on this date, not working or withdrawn, and not already booked or blocked. */
export function availableOn(w: Record<string, any>, date: string, now = new Date()) {
  const d = freshDay(w.day, now);
  return !!d && !['working', 'unavailable'].includes(d.status) && d.from <= date && date <= d.until && freeBetween(w, date, date);
}
const same = (a: unknown, b: string) => String(a ?? '').trim().toLowerCase() === b.trim().toLowerCase();

export interface JobFilter { state?: string; district?: string; city?: string; adda?: string; on?: string; q?: string; skill?: string; area?: string; km?: number; min?: number; max?: number; type?: string; maxDays?: number; from?: string; employer?: string; accommodation?: boolean; transport?: boolean; reach?: '' | 'local' | 'outstation' }
export const LOCAL_KM = 40;
export function filterJobs<T extends Record<string, any>>(jobs: T[], f: JobFilter, home = ''): (T & { km: number | null })[] {
  const from = f.area || home;
  return jobs.map((j) => ({ ...j, km: from ? distanceKm(from, j.area) : null })).filter((j) =>
    has(f.q, j.title, j.skill, j.area, j.employer, j.details) && (!f.skill || j.skill === f.skill)
    // A chosen area with no distance limit means that area only. An unknown distance never passes a distance limit.
    && (!f.area || (f.km ? j.km !== null && j.km <= f.km : j.area.toLowerCase() === f.area.trim().toLowerCase()))
    && (f.area || !f.km || (j.km !== null && j.km <= f.km))
    && (!f.min || (j.wageUnit !== 'piece' && j.rate >= f.min)) && (!f.max || (j.wageUnit !== 'piece' && j.rate <= f.max))
    && (!f.type || j.type === f.type) && (!f.maxDays || j.days <= f.maxDays) && (!f.from || j.date >= f.from)
    && (!f.employer || j.category === f.employer) && (!f.on || (j.date <= f.on && f.on <= endOf(j.date, j.days)))
    && (!f.state || same(j.state, f.state)) && (!f.district || same(j.district, f.district)) && (!f.city || same(j.city, f.city)) && (!f.adda || j.addaId === f.adda) && (!f.accommodation || j.accommodation) && (!f.transport || j.transport)
    && (!f.reach || (j.km !== null && (f.reach === 'local' ? j.km <= LOCAL_KM : j.km > LOCAL_KM))));
}

/** Free on every date asked for: no confirmed booking and no date the worker has blocked. */
export function freeBetween(w: Record<string, any>, from: string, to: string) {
  return !(w.availableFrom && from < w.availableFrom) && ![...(w.busy ?? []), ...(w.blocked ?? [])].some(([a, b]: [string, string]) => overlaps(from, to, a, b));
}
/** Nearest of the worker's home area and preferred locations. */
export function workerKm(w: Record<string, any>, area: string): number | null {
  const d = [w.area, ...(w.locations ?? [])].map((p: string) => distanceKm(p, area)).filter((x): x is number => x !== null);
  return d.length ? Math.min(...d) : null;
}
export interface WorkerFilter { state?: string; district?: string; city?: string; adda?: string; on?: string; relocate?: boolean; q?: string; kind?: 'worker' | 'mastri' | 'team'; skills?: string[]; area?: string; km?: number; years?: number; max?: number; from?: string; to?: string; verified?: boolean; team?: number; certificate?: string }
export function filterWorkers<T extends Record<string, any>>(workers: T[], f: WorkerFilter): (T & { km: number | null })[] {
  return workers.map((w) => ({ ...w, km: f.area ? workerKm(w, f.area) : null })).filter((w) =>
    (!f.kind || (f.kind === 'team' ? w.role === 'mastri' && w.team > 0 : w.role === f.kind))
    && has(f.q, w.name, w.skills.join(' '), w.area, w.workerNo)
    && (f.skills ?? []).every((s) => w.skills.includes(s))
    && (!f.area || (f.km ? w.km !== null && w.km <= f.km : [w.area, ...(w.locations ?? [])].some((p: string) => p.toLowerCase() === f.area!.trim().toLowerCase())))
    && (!f.years || (w.experience ?? 0) >= f.years) && (!f.max || w.rate <= f.max)
    && (!f.from || freeBetween(w, f.from, f.to || f.from))
    && (!f.on || availableOn(w, f.on)) && (!f.adda || (freshDay(w.day)?.addaId === f.adda) || (w.addas ?? []).includes(f.adda))
    && (!f.state || same(w.state, f.state)) && (!f.district || same(w.district, f.district)) && (!f.city || same(w.city, f.city)) && (!f.relocate || w.travel === 'Can relocate')
    && (!f.verified || w.passport.jobs > 0) && (!f.team || w.team + 1 >= f.team)
    && (!f.certificate || (w.certificates ?? []).join(' ').toLowerCase().includes(f.certificate.toLowerCase())));
}

/** Ranks workers for a requirement and says why. Anyone not free on the dates is left out. */
export function matchFor(job: { skill: string; area: string; rate: number; date: string; days: number; certificates?: string[] }, workers: Record<string, any>[]) {
  const to = endOf(job.date, job.days);
  return workers.filter((w) => w.available !== false && w.skills.includes(job.skill) && freeBetween(w, job.date, to)
    && (job.certificates ?? []).every((c) => (w.certificates ?? []).join(' ').toLowerCase().includes(c.toLowerCase())))
    .map((w) => {
      const km = workerKm(w, job.area), reasons = [`Has skill: ${job.skill}`, `Free from ${job.date} to ${to}`];
      let score = 50;
      if (km === 0) { score += 30; reasons.push('Same area or a preferred location'); }
      else if (km !== null && km <= (w.radius || LOCAL_KM)) { score += 20; reasons.push(`About ${km} km away, within the worker's range`); }
      else if (km !== null && w.travel !== 'Local only') { score += 5; reasons.push(`About ${km} km away; worker can travel`); }
      else reasons.push(km === null ? 'Distance not known' : `About ${km} km away, outside the worker's range`);
      if (w.rate <= job.rate) { score += 15; reasons.push('Expected wage is within the offer'); } else reasons.push('Expected wage is above the offer');
      if (w.experience) { score += Math.min(10, w.experience); reasons.push(`${w.experience} years experience (stated by the worker)`); }
      if (job.certificates?.length) reasons.push(`Lists: ${job.certificates.join(', ')} (not verified)`);
      if (w.passport?.days) reasons.push(`${w.passport.days} days of work recorded here`); else { score += 5; reasons.push('New here: fair-chance boost'); }
      return { id: w.id, score, km, reasons };
    }).sort((a, b) => b.score - a.score);
}
