// What a worker allows a mastri to accept on their behalf. Anything outside it needs the worker's own yes.
import { r2 } from './rules.ts';

export interface Authority { skills: string[]; minRate: number; areas: string[]; maxDays: number; from: string; until: string }
const plus = (iso: string, days: number) => new Date(Date.parse(iso) + 5.5 * 3600e3 + days * 864e5).toISOString().slice(0, 10);
const words = (v: unknown) => (Array.isArray(v) ? v : String(v ?? '').split(',')).map((x) => String(x).trim()).filter(Boolean).slice(0, 12);

/** The stored limits, with careful defaults: own skills, own expected wage, 30 days of work, valid for 90 days. */
export function authorityOf(row: Record<string, any>, worker: any): Authority {
  const l = row.limits ?? {}, at = row.at ?? new Date().toISOString();
  const day = (v: unknown, otherwise: string) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : otherwise);
  const skills = words(l.skills);
  return {
    skills: skills.length ? skills : worker?.profile?.skills ?? [], minRate: r2(Number(l.minRate) > 0 ? Number(l.minRate) : worker?.profile?.rate ?? 0), areas: words(l.areas),
    maxDays: Math.min(365, Number(l.maxDays) > 0 ? Number(l.maxDays) : 30), from: day(l.from, plus(at, 0)), until: day(l.until, plus(at, 90)),
  };
}
/** Why a booking falls outside the authority, or an empty string. */
export function outside(a: Authority, job: { skill: string; area: string; rate: number; days: number; date: string }) {
  if (!a.skills.includes(job.skill)) return `${job.skill} is not a permitted kind of work`;
  if (job.rate < a.minRate) return `the wage is below Rs ${a.minRate} a day`;
  if (a.areas.length && !a.areas.some((x) => x.toLowerCase() === job.area.toLowerCase())) return `${job.area} is outside the permitted places`;
  if (job.days > a.maxDays) return `the work is longer than ${a.maxDays} days`;
  if (job.date < a.from || job.date > a.until) return `the date is outside ${a.from} to ${a.until}`;
  return '';
}
