// Employment and Workforce Exchange. A booking exists only when both sides agree to written terms.
// SMS is SIMULATED. Nothing here verifies identity, phone numbers or certificates.
import crypto from 'node:crypto';
import type { Router } from 'express';
import type { Db, Doc } from './db.ts';
import { route, allow, audit, bad, str, num, date, phone, pinOf, hashPin, checkPin, type Ctx } from './core.ts';
import { findByPhone, profileFrom, publicUser } from './auth.ts';
import { notify } from './notices.ts';
import { settlement } from './payments.ts';
import { r2 } from '../shared/rules.ts';
import { endOf, overlaps, dayRate, matchFor, filterJobs, filterWorkers, list, dayWindow, freshDay, WORK_TYPES, WAGE_UNITS, EMPLOYERS, DAY_STATUS } from '../shared/exchange.ts';
import { authorityOf, outside } from '../shared/authority.ts';
import { SKILLS } from '../shared/catalog.ts';

const HIRERS = ['owner', 'manager', 'supervisor', 'hirer', 'mastri'] as const;
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const LIVE = ['confirmed', 'started'];
const DONE = ['completed', 'paid', 'closed'];
const PENDING = ['applied', 'requested', 'waitlisted'];

// Set when the routes are built; the MCP tool uses the same search and the same privacy rules as the screen.
type Search = (c: Ctx, f: Record<string, unknown>) => object[];
const searches = new WeakMap<object, Search>(); // one per database: the sample explorer has its own
export const workforceSearch: Search = (c, f) => searches.get(c.db)!(c, f);

export function rozgarRoutes(db: Db, router: Router) {
  const r = route(db, router);
  const bookings = () => db.list('booking');
  const jobOf = (b: Doc) => db.get('job', b.jobId)!;
  const filled = (jobId: string) => bookings().filter((b) => b.jobId === jobId && [...LIVE, ...DONE].includes(b.state)).length;
  const sms = (userId: string, text: string, bookingId?: string) => {
    const code = bookingId ? crypto.randomInt(100000, 999999).toString() : null;
    db.put('sms', { org: '-', userId, text, code, bookingId: bookingId ?? null, at: new Date().toISOString(), simulated: true });
  };

  // ---- teams: a worker is in a mastri's team only after agreeing ----
  const teamRow = (mastriId: string, workerId: string): Doc | undefined => {
    const row = db.get('team', `${mastriId}_${workerId}`);
    // Workers registered by a mastri before version 3.3 carry only the mastri's id.
    return row ?? (db.get('user', workerId)?.mastriId === mastriId ? { id: '', org: '-', version: 0, mastriId, workerId, status: 'active', delegate: false } : undefined);
  };
  const members = (mastriId: string) => db.list('user').filter((u) => u.profile && teamRow(mastriId, u.id)?.status === 'active');
  // A worker acts for themselves. A mastri acts only for a member who allowed it.
  const today_ = () => today();
  const delegated = (mastriId: string, workerId: string) => { const row = teamRow(mastriId, workerId); const a = row?.status === 'active' && row.delegate ? authorityOf(row, db.get('user', workerId)) : null; return a && a.from <= today_() && today_() <= a.until ? a : null; };
  const workerSide = (u: any, w: any) => u.id === w.id || (u.role === 'mastri' && !!delegated(u.id, w.id));
  // A mastri who accepts for someone else stays inside what that worker allowed.
  const within = (u: any, workerId: string, job: Doc, rate: number) => {
    if (u.id === workerId || u.role !== 'mastri') return;
    const a = delegated(u.id, workerId) ?? bad('The worker has to confirm this themselves', 403);
    const why = outside(a as any, { skill: job.skill, area: job.area, rate, days: job.days, date: job.date });
    if (why) bad(`The worker has to confirm this themselves: ${why}`, 403);
  };
  const hirerSide = (u: any, job: any) => u.org === job.org && (HIRERS as readonly string[]).includes(u.role);

  const passport = (workerId: string) => {
    const done = bookings().filter((b) => b.workerId === workerId && DONE.includes(b.state));
    const stars = done.map((b) => b.ratingByHirer?.stars).filter(Boolean);
    return { jobs: done.length, days: done.reduce((s, b) => s + b.days, 0), rating: stars.length ? r2(stars.reduce((a: number, x: number) => a + x, 0) / stars.length) : null };
  };
  const busy = (workerId: string) => bookings().filter((b) => b.workerId === workerId && LIVE.includes(b.state)).map((b) => { const j = jobOf(b); return [j.date, endOf(j.date, j.days)] as [string, string]; });
  const workerNo = (id: string) => `BC-W-${id.replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase()}`;
  // What an employer may see. No phone number, address, consent record or sign-in detail.
  const card = (w: any) => {
    const { consentAt, notify: _n, searchable, pincode: _p, ...p } = w.profile;
    const b = busy(w.id), now = today();
    return { id: w.id, workerNo: workerNo(w.id), name: w.name, role: w.role, ...p, passport: passport(w.id), busy: b, day: freshDay(w.profile.day) ?? undefined, lastAvailabilityUpdate: w.profile.day?.updatedAt ?? '',
      status: !w.profile.available ? 'Not available' : b.some(([a, z]) => a <= now && now <= z) ? 'Working now' : b.length ? 'Booked later' : 'Available',
      team: w.role === 'mastri' ? members(w.id).length : 0 };
  };
  const listed = (u: any) => !!u.profile && u.profile.searchable !== false && u.profile.available;

  const orgName = (j: Doc) => db.get('org', j.org)?.name ?? db.get('user', j.postedBy)?.name ?? '';
  const publicJob = (c: Ctx, j: Doc) => ({ ...j, org: undefined, projectId: undefined, mine: j.org === c.user.org, filled: filled(j.id), employer: orgName(j) });
  const openJobs = () => db.list('job').filter((j) => endOf(j.date, j.days) >= today() && j.open && !j.direct);

  const view = (c: Ctx, b: Doc) => {
    const job = jobOf(b), w = db.get('user', b.workerId)!, poster = db.get('user', job.postedBy)!;
    const mineAsWorker = workerSide(c.user, w);
    const show = [...LIVE, ...DONE, 'no-show'].includes(b.state);
    const state = PENDING.includes(b.state) && endOf(job.date, job.days) < today() ? 'expired' : b.state;
    const terms = b.terms ?? job;
    return { ...b, state, startCode: mineAsWorker ? undefined : b.state === 'confirmed' ? b.startCode : undefined,
      side: mineAsWorker ? 'worker' : 'hirer',
      job: { title: job.title, type: terms.type, details: terms.details, skill: job.skill, area: job.area, city: job.city ?? '', payFrequency: terms.payFrequency ?? '', food: terms.food ?? '', travelPaid: terms.travelPaid ?? '', returnTravel: terms.returnTravel ?? '', grievance: terms.grievance ?? '', rate: terms.rate, wage: terms.wage ?? terms.rate, wageUnit: terms.wageUnit ?? 'day',
        date: job.date, days: job.days, hours: terms.hours, accommodation: terms.accommodation, transport: terms.transport, projectLinked: !!job.projectId },
      worker: { id: w.id, name: w.name, phone: show ? w.phone : null }, hirer: { name: orgName(job), phone: show ? poster.phone : null } };
  };

  // ---- registration and profile ----
  // Assisted registration (adda volunteer, mastri, shopkeeper). The worker chooses the PIN and consents.
  r.post('/rozgar/assist', (c, req) => {
    allow(c.user, 'owner', 'manager', 'supervisor', 'mastri', 'hirer');
    const b = req.body, p = phone(b.phone);
    if (findByPhone(db, p)) bad('This mobile number is already registered', 409);
    const u = db.put('user', { org: db.id(), role: 'worker', name: str(b.name, 'Name', 80), phone: p, pin: hashPin(pinOf(b.pin)), profile: profileFrom(b), assistedBy: c.user.id });
    if (c.user.role === 'mastri' && b.joinTeam !== false)
      db.put('team', { id: `${c.user.id}_${u.id}`, org: c.user.org, mastriId: c.user.id, workerId: u.id, status: 'active', delegate: false, consent: 'Joined at assisted registration. Booking permission is given only by the worker.', at: new Date().toISOString() });
    audit(db, c.user, 'worker.assisted_registration', u.id);
    return publicUser(u);
  });
  r.get('/rozgar/profile', (c) => (c.user.profile ? { ...card(c.user), phone: c.user.phone, notify: c.user.profile.notify !== false, searchable: c.user.profile.searchable !== false, phoneVerified: false } : null));
  r.post('/rozgar/profile', (c, req) => {
    if (!c.user.profile) bad('Only registered workers and mastris have a work profile', 403);
    const next = { ...profileFrom({ ...req.body, adult: true, consent: true }), consentAt: c.user.profile.consentAt, available: c.user.profile.available,
      searchable: req.body.searchable !== false };
    const u = db.put('user', { ...c.user, profile: next });
    audit(db, c.user, 'profile.updated', u.id, null, { searchable: next.searchable, notify: next.notify });
    return publicUser(u);
  });
  r.post('/rozgar/availability', (c, req) => {
    if (!c.user.profile) bad('Only registered workers have availability', 403);
    const available = req.body.available === true;
    const u = db.put('user', { ...c.user, profile: { ...c.user.profile, available } });
    // Employers who shortlisted this worker hear that the worker is free again.
    if (available && !c.user.profile.available) db.list('saved').filter((s) => s.kind === 'worker' && s.ref === u.id).forEach((s) => notify(db, s.userId, `${u.name} is available again.`, 'search'));
    return publicUser(u);
  });

  // Daily availability, optionally with a check-in to an adda. It expires on its own.
  r.post('/rozgar/day', (c, req) => {
    if (!c.user.profile) bad('Only registered workers have availability', 403);
    const b = req.body, status = DAY_STATUS.includes(b.status) ? b.status as string : bad('Choose your availability');
    const start = status === 'from' ? date(b.from, 'Available from') : today();
    if (start < today()) bad('Available from is in the past');
    const addaId = b.addaId ? (db.get('adda', String(b.addaId)) ?? bad('Adda not found', 404) as any).id : '';
    const hour = Number(process.env.AVAIL_EXPIRY_HOUR) || 20;
    const record = { status, ...dayWindow(status, today(), start, new Date(), hour), hours: String(b.hours ?? '').slice(0, 60), addaId, updatedAt: new Date().toISOString() };
    const profile = { ...c.user.profile, day: record, available: status !== 'unavailable', ...(b.rate ? { rate: num(b.rate, 'Expected daily rate', 1, 100000) } : {}) };
    const u = db.put('user', { ...c.user, profile });
    audit(db, c.user, 'availability.declared', u.id, null, { status, expiresAt: record.expiresAt });
    return card(u);
  });

  // ---- team membership ----
  const teamView = (c: Ctx) => {
    if (c.user.role === 'mastri') return db.list('user').filter((u) => u.profile && teamRow(c.user.id, u.id))
      .map((u) => { const row = teamRow(c.user.id, u.id)!; return { ...card(u), membership: row.status, delegate: !!delegated(c.user.id, u.id), authority: row.delegate ? authorityOf(row, u) : null }; });
    return db.list('user').filter((u) => u.role === 'mastri' && teamRow(u.id, c.user.id))
      .map((m) => { const row = teamRow(m.id, c.user.id)!; return { mastriId: m.id, name: m.name, membership: row.status, delegate: row.delegate, authority: row.delegate ? authorityOf(row, c.user) : null, seeAttendance: !!row.seeAttendance, seeWage: !!row.seeWage }; });
  };
  r.get('/rozgar/team', (c) => teamView(c));
  r.post('/rozgar/team/invite', (c, req) => {
    allow(c.user, 'mastri');
    const w = db.get('user', str(req.body.workerId, 'Worker'));
    if (!w || w.role !== 'worker' || !listed(w)) bad('Worker not found', 404);
    const row = teamRow(c.user.id, w!.id);
    if (row?.status === 'active') bad('Already in your team', 409);
    db.put('team', { id: `${c.user.id}_${w!.id}`, org: c.user.org, mastriId: c.user.id, workerId: w!.id, status: 'invited', delegate: false, at: new Date().toISOString() });
    notify(db, w!.id, `${c.user.name} invited you to join a team.`, 'profile');
    sms(w!.id, `${c.user.name} invites you to join a team. Sign in to answer.`);
    audit(db, c.user, 'team.invited', w!.id);
    return teamView(c);
  });
  // Only the worker answers, changes the permission to book, or leaves.
  r.post('/rozgar/team/respond', (c, req) => {
    allow(c.user, 'worker');
    const mastriId = str(req.body.mastriId, 'Mastri');
    const row = teamRow(mastriId, c.user.id);
    if (!row) bad('Invitation not found', 404);
    const status = req.body.accept === true ? 'active' : row!.status === 'active' ? 'left' : 'declined';
    const delegate = status === 'active' && req.body.delegate === true;
    const keep = status === 'active';
    const flag = (k: string) => keep && (req.body[k] === undefined ? !!(row as any)[k] : req.body[k] === true);
    db.put('team', { id: `${mastriId}_${c.user.id}`, org: db.get('user', mastriId)!.org, mastriId, workerId: c.user.id, status, delegate, limits: delegate ? authorityOf({ limits: req.body.limits, at: new Date().toISOString() }, c.user) : null,
      seeAttendance: flag('seeAttendance'), seeWage: flag('seeWage'), consent: 'Answered by the worker', at: new Date().toISOString() });
    notify(db, mastriId, `${c.user.name} ${status === 'active' ? 'joined your team' : status === 'left' ? 'left your team' : 'declined your team invitation'}.`, 'mastri');
    audit(db, c.user, `team.${status}`, mastriId);
    return teamView(c);
  });

  // ---- search ----
  const q = (v: unknown) => (typeof v === 'string' ? v : '');
  const search: Search = (c, f) => {
    allow(c.user, ...HIRERS);
    return filterWorkers(db.list('user').filter((u) => listed(u) && u.id !== c.user.id).map(card), {
      q: q(f.q), kind: (['worker', 'mastri', 'team'].includes(q(f.kind)) ? q(f.kind) : undefined) as any, skills: list(q(f.skills)), area: q(f.area), km: Number(f.km) || 0,
      years: Number(f.years) || 0, state: q(f.state), district: q(f.district), city: q(f.city), adda: q(f.adda), on: q(f.on), relocate: f.relocate === '1', max: Number(f.max) || 0, from: q(f.from), to: q(f.to), verified: f.verified === '1', team: Number(f.team) || 0, certificate: q(f.certificate) });
  };
  searches.set(db, search);
  r.get('/rozgar/workers', (c, req) => search(c, req.query as Record<string, unknown>));
  r.get('/rozgar/jobs', (c, req) => {
    const f = req.query as Record<string, unknown>;
    return filterJobs(openJobs().map((j) => publicJob(c, j)), { q: q(f.q), skill: q(f.skill), area: q(f.area), km: Number(f.km) || 0, min: Number(f.min) || 0, max: Number(f.max) || 0,
      type: q(f.type), state: q(f.state), district: q(f.district), city: q(f.city), adda: q(f.adda), on: q(f.on), maxDays: Number(f.maxDays) || 0, from: q(f.from), employer: q(f.employer), accommodation: f.accommodation === '1', transport: f.transport === '1', reach: q(f.reach) as any }, c.user.profile?.area ?? '');
  });
  r.get('/rozgar/recommended', (c) => {
    if (!c.user.profile) return [];
    const me = card(c.user);
    return openJobs().filter((j) => j.org !== c.user.org && me.skills.includes(j.skill) && filled(j.id) < j.positions)
      .map((j) => ({ ...publicJob(c, j), match: matchFor(j as any, [me])[0] })).filter((j) => j.match).sort((a, b) => b.match!.score - a.match!.score).slice(0, 10);
  });

  // ---- requirements ----
  const jobFrom = (c: Ctx, b: any, extra: object = {}) => {
    const day = date(b.date, 'Work date');
    if (day < today()) bad('Work date is in the past');
    if (!SKILLS.includes(b.skill)) bad('Choose a skill');
    const type = WORK_TYPES.includes(b.type) ? b.type : 'day';
    const wageUnit = WAGE_UNITS.includes(b.wageUnit) ? b.wageUnit : type === 'piece-rate' ? 'piece' : type === 'weekly' ? 'week' : type === 'monthly' ? 'month' : 'day';
    const wage = num(b.wage ?? b.rate, 'Wage offered', 1, 1e7);
    let projectId = null;
    if (b.projectId) { const p = db.get('project', b.projectId); if (!p || p.org !== c.user.org) bad('Project not found', 404); projectId = p!.id; }
    const category = EMPLOYERS.includes(b.category) ? b.category : c.user.role === 'hirer' ? 'Individual' : c.user.role === 'mastri' ? 'Contractor' : 'Construction company';
    const job = db.put('job', { org: c.user.org, postedBy: c.user.id, projectId, title: str(b.title, 'Title', 120), details: String(b.details ?? '').slice(0, 1000),
      type, skill: b.skill, area: str(b.area, 'Area', 80), wage, wageUnit, rate: dayRate(wage, wageUnit), date: day,
      days: Math.floor(num(b.days || 1, 'Days', 1, ['monthly', 'contract', 'permanent'].includes(type) ? 365 : 90)), positions: Math.floor(num(b.positions || 1, 'Positions', 1, 200)),
      hours: String(b.hours || '8 hours a day').slice(0, 60), accommodation: b.accommodation === true, transport: b.transport === true, category, department: String(b.department ?? '').slice(0, 80),
      certificates: list(b.certificates).slice(0, 8), open: true,
      ...Object.fromEntries(['state', 'district', 'city', 'pincode', 'payFrequency', 'food', 'travelPaid', 'returnTravel', 'grievance'].map((k) => [k, String(b[k] ?? '').trim().slice(0, 120)])),
      addaId: b.addaId && db.get('adda', String(b.addaId)) ? String(b.addaId) : '', ...extra });
    return job;
  };
  const announce = (job: Doc) => {
    const open = db.list('user').filter((u) => listed(u) && u.profile.notify !== false && u.org !== job.org);
    const matched = new Set(matchFor(job as any, open.filter((u) => u.profile.skills.includes(job.skill)).map(card)).filter((m) => m.km === null || m.km <= 40).map((m) => m.id));
    db.list('saved').filter((s) => s.kind === 'search' && s.alert && filterJobs([{ ...job, employer: orgName(job) }], s.filter, db.get('user', s.userId)?.profile?.area ?? '').length)
      .forEach((s) => matched.add(s.userId));
    matched.forEach((id) => notify(db, id, `New work: ${job.title}, ${job.area}, ${job.date}, Rs ${job.wage} per ${job.wageUnit}.`, 'rozgar'));
  };
  r.post('/rozgar/jobs', (c, req) => { allow(c.user, ...HIRERS); const job = jobFrom(c, req.body); announce(job); audit(db, c.user, 'job.posted', job.id); return job; });

  // Saved jobs, shortlisted workers and saved searches, private to the person who saved them.
  const savedOf = (userId: string) => db.list('saved').filter((x) => x.userId === userId).map((x) => ({ id: x.id, kind: x.kind, ref: x.ref, name: x.name, filter: x.filter, alert: x.alert }));
  r.get('/rozgar/saved', (c) => savedOf(c.user.id));
  r.post('/rozgar/saved', (c, req) => {
    const b = req.body, kind = ['job', 'worker', 'search'].includes(b.kind) ? b.kind : bad('Choose a job, a worker or a search');
    if (kind === 'worker') allow(c.user, ...HIRERS);
    const ref = str(b.ref, 'Item', 80);
    if (kind !== 'search' && (kind === 'job' ? !db.get('job', ref) : !db.get('user', ref)?.profile)) bad('Not found', 404);
    const id = `${c.user.id}_${kind}_${ref}`;
    if (b.on === false) db.del('saved', id);
    else db.put('saved', { id, org: c.user.org, userId: c.user.id, kind: kind as string, ref,
      ...(kind === 'search' ? { name: str(b.name, 'Search name', 60), filter: typeof b.filter === 'object' && b.filter ? b.filter : {}, alert: b.alert !== false } : {}) });
    return savedOf(c.user.id);
  });
  r.get('/rozgar/match/:jobId', (c, req) => {
    const job = db.get('job', String(req.params.jobId));
    if (!job || !hirerSide(c.user, job)) bad('Not found', 404);
    const ranked = matchFor(job as any, db.list('user').filter((u) => listed(u) && u.id !== c.user.id).map(card));
    return { agent: 9, needsHuman: true, note: 'Suggestions only. Nothing is booked automatically.', matches: ranked.slice(0, 20).map((m) => ({ ...m, worker: card(db.get('user', m.id)) })) };
  });

  // ---- applications, invitations and the answer ----
  const termsOf = (job: Doc, over: object = {}) => ({ payFrequency: job.payFrequency ?? '', food: job.food ?? '', travelPaid: job.travelPaid ?? '', returnTravel: job.returnTravel ?? '', grievance: job.grievance ?? '', type: job.type, wage: job.wage ?? job.rate, wageUnit: job.wageUnit ?? 'day', rate: job.rate, hours: job.hours, accommodation: job.accommodation, transport: job.transport, details: job.details, ...over });
  const create = (c: Ctx, job: Doc, worker: Doc, state: 'applied' | 'requested', over: object = {}) => {
    const id = `${job.id}_${worker.id}`;
    const prev = db.get('booking', id);
    if (prev && !['declined', 'cancelled', 'withdrawn'].includes(prev.state)) return prev;
    const full = filled(job.id) >= job.positions;
    const initiatedBy = state === 'applied' ? 'worker' : 'hirer';
    const b = db.put('booking', { id, org: job.org, jobId: job.id, workerId: worker.id, state: full ? 'waitlisted' : state, initiatedBy, days: job.days, advance: 0, payment: null,
      terms: termsOf(job, over), accepted: { [initiatedBy]: new Date().toISOString() }, shortlisted: false, startCode: null });
    const target = state === 'applied' ? job.postedBy : worker.id;
    const text = `${state === 'applied' ? worker.name + ' applied for' : 'Work request:'} ${job.title}, ${job.date}, Rs ${b.terms.wage} per ${b.terms.wageUnit}.`;
    sms(target, `${text} Reply 1 = yes, 2 = no.`, full ? undefined : id);
    notify(db, target, text, 'bookings');
    audit(db, c.user, `booking.${b.state}`, id);
    return b;
  };
  r.post('/rozgar/apply', (c, req) => {
    const job = db.get('job', req.body.jobId);
    const worker = db.get('user', req.body.workerId ?? c.user.id);
    if (!job?.open || job.direct || !worker?.profile) bad('Job or worker not found', 404);
    if (!workerSide(c.user, worker)) bad('You cannot apply for this worker', 403);
    if (job!.org === c.user.org || job!.org === worker!.org) bad('You cannot apply to your own job');
    within(c.user, worker!.id, job!, job!.rate);
    return view(c, create(c, job!, worker!, 'applied'));
  });
  const invitable = (c: Ctx, workerId: unknown) => {
    const worker = db.get('user', String(workerId));
    if (!worker?.profile) bad('Job or worker not found', 404);
    if (!worker!.profile.available) bad('This worker is not available', 409);
    // Someone who left the public directory can only be invited by an employer they have already worked with.
    if (worker!.profile.searchable === false && !bookings().some((b) => b.workerId === worker!.id && b.org === c.user.org)) bad('This worker is not open to offers', 403);
    if (worker!.id === c.user.id) bad('You cannot be both hirer and worker side');
    if (c.user.role === 'mastri' && teamRow(c.user.id, worker!.id)?.delegate) bad('You cannot be both hirer and worker side');
    return worker!;
  };
  const myJob = (c: Ctx, jobId: unknown) => {
    const job = db.get('job', String(jobId));
    if (!job?.open || !hirerSide(c.user, job)) bad('Job or worker not found', 404);
    return job!;
  };
  r.post('/rozgar/request', (c, req) => view(c, create(c, myJob(c, req.body.jobId), invitable(c, req.body.workerId), 'requested')));
  // Many workers for one requirement. Each answers separately, so the requirement can be partly filled.
  r.post('/rozgar/invite-many', (c, req) => {
    const job = myJob(c, req.body.jobId);
    const ids: string[] = Array.isArray(req.body.workerIds) && req.body.workerIds.length <= 200 ? req.body.workerIds : bad('Choose workers');
    return ids.map((id) => view(c, create(c, job, invitable(c, id), 'requested')));
  });
  // A work offer to one chosen worker, with the terms written down. It becomes a booking only if accepted.
  r.post('/rozgar/offer', (c, req) => {
    allow(c.user, ...HIRERS);
    const worker = invitable(c, req.body.workerId);
    const job = jobFrom(c, { ...req.body, positions: 1 }, { direct: true });
    return view(c, create(c, job, worker, 'requested'));
  });
  // The whole of a mastri's team. Every member is invited separately.
  r.post('/rozgar/offer-team', (c, req) => {
    allow(c.user, ...HIRERS);
    const mastri = db.get('user', str(req.body.mastriId, 'Mastri'));
    if (!mastri || mastri.role !== 'mastri' || !listed(mastri) || mastri.id === c.user.id) bad('Team not found', 404);
    const everyone = [mastri!, ...members(mastri!.id).filter((u) => u.profile.available)];
    if (everyone.length < 2) bad('This mastri has no team members available', 409);
    const job = jobFrom(c, { ...req.body, positions: everyone.length }, { direct: true, teamOf: mastri!.id });
    notify(db, mastri!.id, `Team work offer: ${job.title}, ${everyone.length} people, ${job.date}.`, 'bookings');
    return { jobId: job.id, invited: everyone.map((w) => view(c, create(c, job, w, 'requested'))).length };
  });

  const clash = (workerId: string, job: Doc, except: string) => {
    const to = endOf(job.date, job.days), w = db.get('user', workerId)!;
    if (bookings().some((x) => x.workerId === workerId && x.id !== except && LIVE.includes(x.state) && overlaps(job.date, to, jobOf(x).date, endOf(jobOf(x).date, jobOf(x).days)))) return 'Worker is already booked on these dates';
    if ((w.profile?.blocked ?? []).some(([a, b]: [string, string]) => overlaps(job.date, to, a, b))) return 'Worker has marked these dates as not available';
    return '';
  };
  // Links a confirmed worker to the employer's project workforce register.
  const enrol = (job: Doc, w: Doc, terms: any) => {
    if (!job.projectId) return;
    const row = db.list('worker', job.org).find((x) => x.phone === w.phone);
    const projects = [...new Set([...(row?.projects ?? []), job.projectId])];
    if (row) db.put('worker', { ...row, linkedUser: w.id, projects });
    else db.put('worker', { org: job.org, name: w.name, phone: w.phone, skill: job.skill, rate: terms.rate, mastri: job.teamOf ? db.get('user', job.teamOf)!.name : db.list('lquote').find((q) => q.jobId === job.id && q.memberIds.includes(w.id)) ? db.get('user', db.list('lquote').find((q) => q.jobId === job.id && q.memberIds.includes(w.id))!.mastriId)!.name : '', linkedUser: w.id, projects });
  };
  const confirm = (c: Ctx, booking: Doc) => {
    const job = jobOf(booking), w = db.get('user', booking.workerId)!;
    if (endOf(job.date, job.days) < today()) bad('This work date has passed', 409);
    if (filled(job.id) >= job.positions) bad('All positions are filled', 409);
    const why = clash(w.id, job, booking.id);
    if (why) bad(why, 409);
    const side = booking.initiatedBy === 'worker' ? 'hirer' : 'worker';
    const next = db.put('booking', { ...booking, state: 'confirmed', startCode: crypto.randomInt(1000, 9999).toString(), accepted: { ...booking.accepted, [side]: new Date().toISOString(), by: c.user.id } } as Doc);
    enrol(job, w, booking.terms ?? job);
    notify(db, w.id, `Booking confirmed: ${job.title}, ${job.date}, Rs ${(booking.terms ?? job).rate} per day.`, 'bookings', `${booking.id}_confirmed`);
    return next;
  };
  function respond(c: Ctx, bookingId: string, accept: boolean) {
    const booking = (db.get('booking', bookingId) ?? bad('Booking not found', 404)) as Doc, job = jobOf(booking), w = db.get('user', booking.workerId)!;
    if (!PENDING.includes(booking.state)) bad('This booking is no longer pending', 409);
    const allowed = booking.initiatedBy === 'worker' ? hirerSide(c.user, job) : workerSide(c.user, w);
    if (!allowed) bad('The other side has to answer this', 403);
    if (accept && booking.initiatedBy === 'hirer') within(c.user, w.id, job, (booking.terms ?? job).rate);
    const next = accept ? confirm(c, booking) : db.put('booking', { ...booking, state: 'declined' } as Doc);
    const other = booking.initiatedBy === 'worker' ? w.id : job.postedBy;
    sms(other, `${job.title}: ${accept ? 'CONFIRMED' : 'declined'}.`);
    notify(db, other, `${job.title}: ${accept ? 'confirmed' : 'declined'} (${w.name}).`, 'bookings');
    audit(db, c.user, `booking.${next.state}`, booking.id);
    return view(c, next);
  }
  r.post('/rozgar/respond', (c, req) => respond(c, str(req.body.bookingId, 'Booking'), req.body.accept === true));
  r.get('/rozgar/sms', (c) => db.list('sms').filter((m) => m.userId === c.user.id).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50));
  r.post('/rozgar/sms-reply', (c, req) => {
    const m = db.list('sms').find((x) => x.userId === c.user.id && x.code && x.code === String(req.body.code)) ?? bad('Unknown code', 404);
    if (!['1', '2'].includes(String(req.body.reply))) bad('Reply 1 or 2');
    return respond(c, (m as Doc).bookingId, String(req.body.reply) === '1');
  });

  // ---- labour quotations from a mastri ----
  const quoteView = (x: Doc) => { const j = db.get('job', x.jobId)!; return { id: x.id, jobId: x.jobId, job: j.title, date: j.date, employer: orgName(j), mastri: db.get('user', x.mastriId)!.name, workers: x.memberIds.map((id: string) => db.get('user', id)!.name), rate: x.rate, notes: x.notes, status: x.status, mine: false }; };
  const quotesFor = (c: Ctx) => db.list('lquote').filter((x) => x.mastriId === c.user.id || (x.org === c.user.org && (HIRERS as readonly string[]).includes(c.user.role)))
    .map((x) => ({ ...quoteView(x), mine: x.mastriId === c.user.id }));
  r.get('/rozgar/quotes', (c) => quotesFor(c));
  r.post('/rozgar/quote', (c, req) => {
    allow(c.user, 'mastri');
    const job = db.get('job', str(req.body.jobId, 'Job'));
    if (!job?.open || job.direct || job.org === c.user.org) bad('Job not found', 404);
    const ids: string[] = [...new Set<string>(Array.isArray(req.body.memberIds) ? req.body.memberIds : [])];
    // A mastri may propose any member of the team. Booking still needs each worker's own confirmation or valid authority.
    if (!ids.length || ids.some((id) => id !== c.user.id && teamRow(c.user.id, id)?.status !== 'active')) bad('Choose people who are in your team', 403);
    const x = db.put('lquote', { id: `${job!.id}_${c.user.id}`, org: job!.org, jobId: job!.id, mastriId: c.user.id, memberIds: ids, rate: num(req.body.rate, 'Quoted rate per worker per day', 1, 100000), notes: String(req.body.notes ?? '').slice(0, 500), status: 'submitted' });
    notify(db, job!.postedBy, `Labour quotation from ${c.user.name} for ${job!.title}.`, 'recruit');
    audit(db, c.user, 'quotation.submitted', x.id);
    return quotesFor(c);
  });
  r.post('/rozgar/quote/decide', (c, req) => {
    const x = (db.get('lquote', str(req.body.quoteId, 'Quotation')) ?? bad('Quotation not found', 404)) as Doc, job = db.get('job', x.jobId)!;
    if (x.status !== 'submitted') bad('This quotation is already decided', 409);
    const action = req.body.action;
    if (action === 'withdraw') { if (x.mastriId !== c.user.id) bad('Quotation not found', 404); }
    else if (!hirerSide(c.user, job)) bad('Quotation not found', 404);
    if (action === 'accept') {
      if (x.memberIds.length > job.positions - filled(job.id)) bad('The quotation has more workers than the places open', 409);
      // Check everyone before booking anyone.
      const blocked = x.memberIds.map((id: string) => clash(id, job, '') && `${db.get('user', id)!.name}: ${clash(id, job, '')}`).filter(Boolean);
      if (blocked.length) bad(blocked.join('; '), 409);
      x.memberIds.forEach((id: string) => {
        const w = db.get('user', id)!, terms = { rate: x.rate, wage: x.rate, wageUnit: 'day' };
        const authority = id === x.mastriId ? true : (() => { const g = delegated(x.mastriId, id); return !!g && !outside(g, { skill: job.skill, area: job.area, rate: x.rate, days: job.days, date: job.date }); })();
        const b = create(c, job, w, authority ? 'applied' : 'requested', terms);
        if (authority && PENDING.includes(b.state)) confirm(c, b);
        notify(db, id, authority ? `${job.title}: booked through your mastri at Rs ${x.rate} per day.` : `${job.title}: your mastri's quotation was accepted. Please confirm your own place.`, 'bookings');
      });
    }
    const status = action === 'accept' ? 'accepted' : action === 'withdraw' ? 'withdrawn' : 'rejected';
    db.put('lquote', { ...x, status });
    notify(db, x.mastriId, `Quotation for ${job.title}: ${status}.`, 'mastri');
    audit(db, c.user, `quotation.${status}`, x.id);
    return quotesFor(c);
  });

  // ---- bookings ----
  const mineBookings = (c: Ctx) => bookings().filter((b) => hirerSide(c.user, jobOf(b)) || workerSide(c.user, db.get('user', b.workerId)!));
  r.get('/rozgar/bookings', (c) => mineBookings(c).map((b) => view(c, b)));
  r.post('/rozgar/action', (c, req) => {
    const booking = (db.get('booking', req.body.bookingId) ?? bad('Booking not found', 404)) as Doc, job = jobOf(booking), w = db.get('user', booking.workerId)!;
    const isW = workerSide(c.user, w), isH = hirerSide(c.user, job);
    if (!isW && !isH) bad('Booking not found', 404);
    const need = (cond: boolean) => { if (!cond) bad('This step is not allowed now', 409); };
    const action = req.body.action;
    let patch: Record<string, unknown> = {};
    if (action === 'start') { need(isW && booking.state === 'confirmed'); if (String(req.body.startCode) !== booking.startCode) bad('Wrong start code'); patch = { state: 'started' }; }
    else if (action === 'complete') { need(isH && booking.state === 'started'); patch = { state: 'completed' }; }
    else if (action === 'pay') { need(isH && booking.state === 'completed'); patch = { state: 'paid', payment: { amount: r2(num(req.body.amount, 'Amount', 1)), at: new Date().toISOString(), manual: true, ...settlement(db, booking.org, req.body) } }; }
    else if (action === 'received') { need(isW && booking.state === 'paid'); patch = { state: 'closed' }; }
    else if (action === 'notreceived') { need(isW && booking.state === 'paid'); patch = { payment: { ...(booking.payment as any), disputed: str(req.body.text, 'What is wrong', 300) } }; }
    else if (action === 'shortlist') { need(isH && booking.initiatedBy === 'worker' && PENDING.includes(booking.state)); patch = { shortlisted: !booking.shortlisted }; }
    else if (action === 'withdraw') { need(PENDING.includes(booking.state) && (booking.initiatedBy === 'worker' ? isW : isH)); patch = { state: 'withdrawn' }; }
    else if (action === 'cancel') { need([...PENDING, 'confirmed'].includes(booking.state)); patch = { state: 'cancelled', cancelledBy: isW ? 'worker' : 'hirer' }; }
    else if (action === 'noshow') { need(isH && booking.state === 'confirmed' && job.date <= today()); patch = { state: 'no-show' }; }
    else if (action === 'rate') {
      need(DONE.includes(booking.state));
      patch = { [isW ? 'ratingByWorker' : 'ratingByHirer']: { stars: Math.round(num(req.body.stars, 'Stars', 1, 5)) } };
    } else if (action === 'complain') {
      db.put('complaint', { org: booking.org, bookingId: booking.id, by: c.user.id, against: isW ? job.postedBy : w.id, text: str(req.body.text, 'Complaint', 1000), at: new Date().toISOString(), due: new Date(Date.now() + 30 * 86400e3).toISOString(), status: 'open' });
    } else bad('Unknown action');
    const next = db.put('booking', { ...booking, ...patch } as Doc);
    const other = isW ? job.postedBy : w.id;
    const news: Record<string, string> = { pay: `${job.title}: payment of Rs ${(patch.payment as any)?.amount} recorded by the employer. Confirm when you receive it.`, received: `${job.title}: ${w.name} confirmed receiving the money.`, notreceived: `${job.title}: ${w.name} says the money was not received.`,
      cancel: `${job.title}: booking cancelled.`, withdraw: `${job.title}: request withdrawn.`, shortlist: patch.shortlisted ? `${job.title}: you are shortlisted.` : '', complete: `${job.title}: marked completed.`, complain: `${job.title}: a complaint was raised.`, noshow: `${job.title}: marked as not attended.` };
    if (news[action]) notify(db, other, news[action], 'bookings');
    audit(db, c.user, `booking.${action}`, booking.id);
    return view(c, next);
  });

  // ---- complaints, answers and one appeal ----
  const complaintsFor = (c: Ctx) => db.list('complaint').filter((x) => x.by === c.user.id || x.against === c.user.id)
    .map((x) => ({ id: x.id, text: x.text, status: x.status, due: x.due.slice(0, 10), answer: x.answer ?? '', appeal: x.appeal ?? '', mine: x.by === c.user.id, job: jobOf(db.get('booking', x.bookingId)!).title }));
  r.get('/rozgar/complaints', (c) => complaintsFor(c));
  r.post('/rozgar/complaints/update', (c, req) => {
    const x = db.get('complaint', str(req.body.id, 'Complaint'));
    if (!x || (x.by !== c.user.id && x.against !== c.user.id)) bad('Complaint not found', 404);
    const text = str(req.body.text, 'Text', 1000), mine = x!.by === c.user.id;
    if (req.body.action === 'answer') { if (mine || x!.status !== 'open') bad('This step is not allowed now', 409); db.put('complaint', { ...x!, answer: text, status: 'answered' }); }
    else if (req.body.action === 'appeal') { if (!mine || x!.status !== 'answered') bad('This step is not allowed now', 409); db.put('complaint', { ...x!, appeal: text, status: 'appealed' }); }
    else if (req.body.action === 'resolve') { if (!mine) bad('Only the person who complained can close it', 403); db.put('complaint', { ...x!, status: 'resolved' }); }
    else bad('Unknown action');
    notify(db, mine ? x!.against : x!.by, 'A complaint was updated.', 'bookings');
    audit(db, c.user, `complaint.${req.body.action}`, x!.id);
    return complaintsFor(c);
  });

  // ---- the employer's recruitment position, from its own records and the consented directory ----
  r.get('/rozgar/recruitment', (c) => {
    allow(c.user, ...HIRERS);
    const now = today();
    const jobs = db.list('job', c.user.org).filter((j) => j.open && endOf(j.date, j.days) >= now);
    const mine = db.list('booking', c.user.org);
    const pool = db.list('user').filter((u) => listed(u) && u.org !== c.user.org).map(card);
    const vacancies = jobs.map((j) => {
      const of = mine.filter((b) => b.jobId === j.id), got = filled(j.id);
      return { id: j.id, title: j.title, skill: j.skill, area: j.area, date: j.date, direct: !!j.direct, department: j.department ?? '',
        project: j.projectId ? db.get('project', j.projectId)?.name ?? '' : '', required: j.positions, confirmed: got, shortage: Math.max(0, j.positions - got),
        applications: of.filter((b) => b.initiatedBy === 'worker' && PENDING.includes(b.state)).length,
        matching: got < j.positions ? matchFor(j as any, pool).filter((m) => !of.some((b) => b.workerId === m.id && !['declined', 'cancelled', 'withdrawn'].includes(b.state))).length : 0 };
    });
    const sum = (k: 'required' | 'confirmed' | 'shortage' | 'applications') => vacancies.reduce((s, v) => s + v[k], 0);
    const committed = mine.filter((b) => LIVE.includes(b.state)).reduce((s, b) => { const j = jobOf(b), t = b.terms ?? j; return s + (t.wageUnit === 'piece' ? 0 : t.rate * j.days); }, 0);
    return {
      registered: db.list('worker', c.user.org).length, required: sum('required'), confirmed: sum('confirmed'), shortage: sum('shortage'), applications: sum('applications'),
      invitations: mine.filter((b) => b.initiatedBy === 'hirer' && PENDING.includes(b.state)).length,
      shortlisted: db.list('saved').filter((s) => s.userId === c.user.id && s.kind === 'worker').length + mine.filter((b) => b.shortlisted && PENDING.includes(b.state)).length,
      requests: vacancies.filter((v) => v.shortage > 0).length, committed: r2(committed), vacancies,
      upcoming: pool.filter((w) => w.busy.some(([, z]: [string, string]) => z >= now)).map((w) => ({ name: w.name, skills: w.skills, freeFrom: new Date(Date.parse(w.busy.map(([, z]: [string, string]) => z).sort().at(-1)!) + 864e5).toISOString().slice(0, 10) })).slice(0, 10),
    };
  });

  // ---- a worker's (or mastri's team's) attendance, earnings and money still due ----
  r.get('/rozgar/earnings', (c) => {
    if (!c.user.profile) bad('Only registered workers and mastris have earnings', 403);
    const people = [c.user, ...(c.user.role === 'mastri' ? members(c.user.id).filter((u) => { const row = teamRow(c.user.id, u.id)!; return row.seeAttendance || row.seeWage; }) : [])];
    return people.map((w) => {
      // A mastri sees only what each worker allowed, and only for work done through this mastri's team.
      const row = w.id === c.user.id ? null : teamRow(c.user.id, w.id)!;
      const rows = db.list('worker').filter((x) => x.linkedUser === w.id && (!row || x.mastri === c.user.name));
      const attendance = rows.flatMap((x) => db.list('attendance', x.org).filter((a) => a.workerId === x.id).map((a) => ({ employer: db.get('org', x.org)?.name ?? '', date: a.date, status: a.status, wage: a.wage, approved: a.approved })))
        .sort((a, b) => b.date.localeCompare(a.date));
      const mine = bookings().filter((b) => b.workerId === w.id && (!row || jobOf(b).teamOf === c.user.id || db.get('lquote', `${b.jobId}_${c.user.id}`)));
      const approved = attendance.filter((a) => a.approved).reduce((s, a) => s + a.wage, 0);
      const paidWages = rows.flatMap((x) => db.list('payment', x.org).filter((p) => p.workerId === x.id && p.status !== 'failed')).reduce((s, p) => s + p.amount, 0);
      const paidBookings = mine.filter((b) => b.payment).reduce((s, b) => s + b.payment.amount, 0);
      const owedBookings = mine.filter((b) => b.state === 'completed' && !jobOf(b).projectId).reduce((s, b) => s + (b.terms ?? jobOf(b)).rate * b.days, 0);
      const money = !row || row.seeWage;
      return { name: w.name, workerId: w.id, attendance: !row || row.seeAttendance ? attendance.slice(0, 30).map((a) => (money ? a : { ...a, wage: null })) : [], paid: money ? r2(paidWages + paidBookings) : null, outstanding: money ? r2(Math.max(0, approved - paidWages) + owedBookings) : null,
        history: mine.filter((b) => DONE.includes(b.state)).map((b) => { const j = jobOf(b); return { title: j.title, employer: orgName(j), date: j.date, days: b.days }; }) };
    });
  });
}
