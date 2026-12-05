import crypto from 'node:crypto';
import type { Router } from 'express';
import type { Db } from './db.ts';
import { HttpError, bad, str, phone, pinOf, hashPin, checkPin, audit, num, date } from './core.ts';
import { list, LEVELS, TRAVEL, WORK_TYPES } from '../shared/exchange.ts';
import { SKILLS } from '../shared/catalog.ts';

export function publicUser(u: any) { const { pin, ...rest } = u; return rest; }

function session(db: Db, userId: string) {
  const token = crypto.randomBytes(32).toString('hex');
  db.put('session', { id: crypto.createHash('sha256').update(token).digest('hex'), org: '-', userId, expires: Date.now() + 12 * 3600e3 });
  return { token, user: publicUser(db.get('user', userId)) };
}

export function findByPhone(db: Db, p: string) { return db.list('user').find((u) => u.phone === p); }

export function profileFrom(b: any) {
  const skills = Array.isArray(b.skills) ? b.skills.filter((s: string) => SKILLS.includes(s)) : [];
  if (!skills.length) bad('Choose at least one skill');
  if (b.adult !== true) bad('Only adults aged 18 or above can register');
  if (b.consent !== true) bad('Consent is required');
  return { skills, area: str(b.area, 'Work area', 80), rate: num(b.rate, 'Expected daily rate', 1, 100000), ...extras(b),
    available: true, searchable: true, consentAt: new Date().toISOString() };
}

/** The optional parts of a work profile. Everything here is stated by the worker, not verified. */
export function extras(b: any) {
  const words = (v: unknown, n = 12) => list(v).slice(0, n).map((x) => x.slice(0, 60));
  const pick = (v: unknown, from: string[], otherwise: string) => (from.includes(String(v)) ? String(v) : otherwise);
  const day = (v: unknown, name: string) => (v ? date(v, name) : '');
  const from = day(b.blockedFrom, 'Not available from'), to = day(b.blockedTo, 'Not available until');
  if (to && from && to < from) bad('Not available until is before not available from');
  const blocked = (Array.isArray(b.blocked) ? b.blocked.slice(0, 24) : from ? [[from, to || from]] : []).map((x: any) => {
    const a = date(x?.[0], 'Not available from'), z = date(x?.[1] || x?.[0], 'Not available until');
    if (z < a) bad('Not available until is before not available from');
    return [a, z];
  });
  return {
    experience: num(b.experience ?? 0, 'Experience', 0, 60), level: pick(b.level, LEVELS, 'Skilled'), certificates: words(b.certificates), locations: words(b.locations, 5),
    radius: num(b.radius || 25, 'Search radius in km', 1, 3000), monthly: num(b.monthly || 0, 'Expected monthly wage', 0, 1e7), types: words(b.types, 8).filter((x) => WORK_TYPES.includes(x)),
    availableFrom: day(b.availableFrom, 'Available from'), blocked, travel: pick(b.travel, TRAVEL, 'Local only'),
    state: str(b.state || '-', 'State', 60).replace(/^-$/, ''), district: String(b.district ?? '').trim().slice(0, 60), city: String(b.city ?? '').trim().slice(0, 60), pincode: String(b.pincode ?? '').replace(/\D/g, '').slice(0, 10),
    addas: words(b.addas, 5),
    needsAccommodation: b.needsAccommodation === true, needsTransport: b.needsTransport === true, languages: str(b.languages || 'Telugu', 'Languages', 80), notify: b.notify !== false,
  };
}

export function authRoutes(db: Db, router: Router) {
  const tries = new Map<string, { n: number; until: number }>();
  const open = (path: string, fn: (body: any) => unknown) => router.post(path, (req, res, next) => {
    try { res.json(fn(req.body ?? {})); db.flush(); } catch (e) { next(e); }
  });
  const create = (b: any, role: string, org: string, extra: object = {}) => {
    const p = phone(b.phone);
    if (findByPhone(db, p)) bad('This mobile number is already registered', 409);
    return db.put('user', { org, role, name: str(b.name, 'Name', 80), phone: p, pin: hashPin(pinOf(b.pin)), ...extra });
  };
  // A new construction organisation and its owner.
  open('/auth/register-org', (b) => {
    const orgName = str(b.orgName, 'Organisation name', 100);
    const org = db.id();
    const u = create(b, 'owner', org);
    db.put('org', { id: org, org, name: orgName });
    audit(db, u as any, 'organisation.created', org);
    return session(db, u.id);
  });
  // Workers, mastris and individual hirers (homeowners) have their own private space.
  open('/auth/register-public', (b) => {
    const role = ['worker', 'mastri', 'hirer', 'supplier', 'client', 'consultant'].includes(b.role) ? b.role : bad('Choose a role');
    const extra = !['worker', 'mastri'].includes(role) ? {} : { profile: profileFrom(b) };
    const u = create(b, role as string, db.id(), extra);
    return session(db, u.id);
  });
  open('/auth/login', (b) => {
    const p = phone(b.phone);
    const t = tries.get(p);
    if (t && t.n >= 5 && t.until > Date.now()) throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.');
    const u = findByPhone(db, p);
    if (!u || !checkPin(pinOf(b.pin), u.pin)) {
      tries.set(p, { n: (t && t.until > Date.now() ? t.n : 0) + 1, until: Date.now() + 15 * 60e3 });
      throw new HttpError(401, 'Wrong mobile or PIN');
    }
    tries.delete(p);
    return session(db, u.id);
  });
}
