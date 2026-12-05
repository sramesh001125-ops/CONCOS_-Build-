import crypto from 'node:crypto';
import type { Request, Response, NextFunction, Router } from 'express';
import type { Db, Doc } from './db.ts';
import type { Role } from '../shared/catalog.ts';

export class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }
export const bad = (m: string, s = 400): never => { throw new HttpError(s, m); };

export const str = (v: unknown, name: string, max = 200): string => {
  if (typeof v !== 'string' || !v.trim() || v.length > max) bad(`${name} is required`);
  return (v as string).trim();
};
export const num = (v: unknown, name: string, min = 0, max = 1e11): number => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) bad(`${name} must be a number from ${min} to ${max}`);
  return n as number;
};
export const date = (v: unknown, name = 'date'): string => {
  const s = str(v, name, 10);
  const d = new Date(s + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) bad(`${name} must be a valid date (YYYY-MM-DD)`);
  return s;
};
export const phone = (v: unknown): string => {
  const p = str(v, 'Mobile', 15).replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  if (!/^\d{10}$/.test(p)) bad('Mobile must have 10 digits');
  return p;
};

export const hashPin = (pin: string, salt = crypto.randomBytes(16).toString('hex')) =>
  `${salt}:${crypto.scryptSync(pin, salt, 32).toString('hex')}`;
export const checkPin = (pin: string, stored: string) => {
  const [salt] = stored.split(':');
  return crypto.timingSafeEqual(Buffer.from(hashPin(pin, salt)), Buffer.from(stored));
};
export const pinOf = (v: unknown) => {
  const p = str(v, 'PIN', 12);
  if (!/^\d{6,12}$/.test(p)) bad('PIN must be 6 to 12 digits');
  return p;
};

export type User = Doc & { name: string; phone: string; role: Role };
export type Ctx = { db: Db; user: User };

export function audit(db: Db, user: { id: string; org: string; name: string }, action: string, ref: string, before?: unknown, after?: unknown) {
  db.put('audit', { org: user.org, at: new Date().toISOString(), by: user.id, byName: user.name, action, ref, before: before ?? null, after: after ?? null });
}

export const allow = (user: User, ...roles: Role[]) => { if (!roles.includes(user.role)) bad('Your role cannot do this', 403); };
export const STAFF: Role[] = ['owner', 'manager', 'engineer', 'supervisor', 'storekeeper', 'accountant', 'auditor'];

// Fetch a record only if it belongs to the caller's organisation.
export const own = (c: Ctx, kind: string, id: unknown): Doc => {
  const d = typeof id === 'string' ? c.db.get(kind, id) : undefined;
  if (!d || d.org !== c.user.org) bad('Not found', 404);
  return d!;
};

export function userOf(db: Db, req: Request): User {
  const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
  const s = token ? db.get('session', crypto.createHash('sha256').update(token).digest('hex')) : undefined;
  const user = s && s.expires > Date.now() ? (db.get('user', s.userId) as User | undefined) : undefined;
  if (!user) bad('Please sign in', 401);
  return user!;
}

// For handlers that wait on something (a model call, or an approved action).
export const later = (db: Db, fn: (c: Ctx, req: Request) => Promise<unknown>) => async (req: Request, res: Response, next: NextFunction) => {
  try { res.json((await fn({ db, user: userOf(db, req) }, req)) ?? { ok: true }); db.flush(); }
  catch (e) { next(e); }
};

export function route(db: Db, router: Router) {
  const wrap = (fn: (c: Ctx, req: Request) => unknown) => (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(fn({ db, user: userOf(db, req) }, req) ?? { ok: true });
      db.flush();
    } catch (e) { next(e); }
  };
  return {
    get: (p: string, fn: (c: Ctx, req: Request) => unknown) => router.get(p, wrap(fn)),
    post: (p: string, fn: (c: Ctx, req: Request) => unknown) => router.post(p, wrap(fn)),
  };
}
