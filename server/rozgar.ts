// Labour exchange. A booking exists only when both sides agree. SMS is SIMULATED.
import crypto from 'node:crypto';
import type { Router } from 'express';
import type { Db, Doc } from './db.ts';
import { route, allow, audit, bad, str, num, date, phone, pinOf, hashPin, type Ctx } from './core.ts';
import { findByPhone, profileFrom, publicUser } from './auth.ts';
import { matchWorkers, r2 } from '../shared/rules.ts';
import { SKILLS, JOB_TYPES } from '../shared/catalog.ts';

const HIRERS = ['owner', 'manager', 'supervisor', 'hirer', 'mastri'] as const;
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const endOf = (from: string, days: number) => new Date(Date.parse(from + 'T00:00:00Z') + (days - 1) * 86400e3).toISOString().slice(0, 10);
const LIVE = ['confirmed', 'started'];

export function rozgarRoutes(db: Db, router: Router) {
  const r = route(db, router);
  const bookings = () => db.list('booking');
  const filled = (jobId: string) => bookings().filter((b) => b.jobId === jobId && [...LIVE, 'completed', 'paid', 'closed'].includes(b.state)).length;
  const sms = (userId: string, text: string, bookingId?: string) => {
    const code = bookingId ? crypto.randomInt(100000, 999999).toString() : null;
    db.put('sms', { org: '-', userId, text, code, bookingId: bookingId ?? null, at: new Date().toISOString(), simulated: true });
  };
  // The worker, or the mastri who registered that worker, acts for the worker side.
  const workerSide = (u: any, w: any) => u.id === w.id || (u.role === 'mastri' && w.mastriId === u.id);
  const hirerSide = (u: any, job: any) => u.org === job.org && (HIRERS as readonly string[]).includes(u.role);
  const passport = (workerId: string) => {
    const done = bookings().filter((b) => b.workerId === workerId && ['completed', 'paid', 'closed'].includes(b.state));
    const stars = done.map((b) => b.ratingByHirer?.stars).filter(Boolean);
    return { jobs: done.length, days: done.reduce((s, b) => s + b.days, 0), rating: stars.length ? r2(stars.reduce((a: number, x: number) => a + x, 0) / stars.length) : null };
  };
  // A mastri's team is the workers that mastri registered. Phone numbers are never part of a card.
  const card = (w: any) => ({ id: w.id, name: w.name, ...w.profile, consentAt: undefined, passport: passport(w.id), role: w.role,
    team: w.role === 'mastri' ? db.list('user').filter((u) => u.mastriId === w.id).length : 0 });

  const view = (c: Ctx, b: Doc) => {
    const job = db.get('job', b.jobId)!, w = db.get('user', b.workerId)!, poster = db.get('user', job.postedBy)!;
    const mineAsWorker = workerSide(c.user, w);
    const show = !['applied', 'requested', 'waitlisted', 'declined', 'expired'].includes(b.state) && b.state !== 'cancelled';
    const state = ['applied', 'requested', 'waitlisted'].includes(b.state) && endOf(job.date, job.days) < today() ? 'expired' : b.state;
    return { ...b, state, startCode: mineAsWorker ? undefined : b.state === 'confirmed' ? b.startCode : undefined,
      side: mineAsWorker ? 'worker' : 'hirer', job: { title: job.title, type: job.type, details: job.details, skill: job.skill, area: job.area, rate: job.rate, date: job.date, days: job.days },
      worker: { name: w.name, phone: show ? w.phone : null }, hirer: { name: poster.name, phone: show ? poster.phone : null } };
  };

  // Assisted registration (adda volunteer, mastri, shopkeeper). The worker chooses the PIN and consents.
  r.post('/rozgar/assist', (c, req) => {
    allow(c.user, 'owner', 'manager', 'supervisor', 'mastri', 'hirer');
    const b = req.body, p = phone(b.phone);
    if (findByPhone(db, p)) bad('This mobile number is already registered', 409);
    const u = db.put('user', { org: db.id(), role: 'worker', name: str(b.name, 'Name', 80), phone: p, pin: hashPin(pinOf(b.pin)), profile: profileFrom(b),
      assistedBy: c.user.id, mastriId: c.user.role === 'mastri' ? c.user.id : null });
    audit(db, c.user, 'worker.assisted_registration', u.id);
    return publicUser(u);
  });
  r.get('/rozgar/team', (c) => { allow(c.user, 'mastri'); return db.list('user').filter((u) => u.mastriId === c.user.id).map(card); });
  r.post('/rozgar/availability', (c, req) => {
    if (!c.user.profile) bad('Only registered workers have availability', 403);
    return publicUser(db.put('user', { ...c.user, profile: { ...c.user.profile, available: req.body.available === true } }));
  });

  r.get('/rozgar/workers', (c) => {
    allow(c.user, ...HIRERS);
    return db.list('user').filter((u) => u.profile?.available && u.id !== c.user.id).map(card);
  });
  r.get('/rozgar/jobs', (c) => db.list('job').filter((j) => endOf(j.date, j.days) >= today() && j.open && !j.direct)
    .map((j) => ({ ...j, org: undefined, projectId: undefined, mine: j.org === c.user.org, filled: filled(j.id), employer: db.get('org', j.org)?.name ?? db.get('user', j.postedBy)?.name ?? '' })));
  const jobFrom = (c: Ctx, b: any, extra: object = {}) => {
    const day = date(b.date, 'Work date');
    if (day < today()) bad('Work date is in the past');
    if (!SKILLS.includes(b.skill)) bad('Choose a skill');
    const type = JOB_TYPES.includes(b.type) ? b.type : 'day';
    let projectId = null;
    if (b.projectId) { const p = db.get('project', b.projectId); if (!p || p.org !== c.user.org) bad('Project not found', 404); projectId = p!.id; }
    return db.put('job', { org: c.user.org, postedBy: c.user.id, projectId, title: str(b.title, 'Title', 120), details: String(b.details ?? '').slice(0, 1000),
      type, skill: b.skill, area: str(b.area, 'Area', 80), rate: num(b.rate, 'Daily rate offered', 1, 100000), date: day,
      days: Math.floor(num(b.days ?? 1, 'Days', 1, ['contract', 'permanent'].includes(type) ? 365 : 90)), positions: Math.floor(num(b.positions ?? 1, 'Positions', 1, 200)), open: true, ...extra });
  };
  r.post('/rozgar/jobs', (c, req) => { allow(c.user, ...HIRERS); return jobFrom(c, req.body); });

  // Saved jobs and shortlisted workers, private to the person who saved them.
  const savedOf = (userId: string) => db.list('saved').filter((x) => x.userId === userId);
  r.get('/rozgar/saved', (c) => savedOf(c.user.id).map((x) => ({ kind: x.kind, ref: x.ref })));
  r.post('/rozgar/saved', (c, req) => {
    const b = req.body, kind = ['job', 'worker'].includes(b.kind) ? b.kind : bad('Choose a job or a worker');
    if (kind === 'worker') allow(c.user, ...HIRERS);
    const ref = str(b.ref, 'Item', 80);
    if (kind === 'job' ? !db.get('job', ref) : !db.get('user', ref)?.profile) bad('Not found', 404);
    const id = `${c.user.id}_${kind}_${ref}`;
    if (b.on === false) db.del('saved', id); else db.put('saved', { id, org: c.user.org, userId: c.user.id, kind: kind as string, ref });
    return savedOf(c.user.id).map((x) => ({ kind: x.kind, ref: x.ref }));
  });
  r.get('/rozgar/match/:jobId', (c, req) => {
    const job = db.get('job', String(req.params.jobId));
    if (!job || !hirerSide(c.user, job)) bad('Not found', 404);
    const workers = db.list('user').filter((u) => u.profile && u.id !== c.user.id);
    const ranked = matchWorkers(job as any, workers.map((w) => ({ id: w.id, ...w.profile, daysWorked: passport(w.id).days })));
    return { agent: 9, needsHuman: true, note: 'Suggestions only. Nothing is booked automatically.', matches: ranked.slice(0, 20).map((m) => ({ ...m, worker: card(db.get('user', m.id)) })) };
  });

  const create = (c: Ctx, job: Doc, worker: Doc, state: 'applied' | 'requested') => {
    const id = `${job.id}_${worker.id}`;
    const prev = db.get('booking', id);
    if (prev && !['declined', 'cancelled'].includes(prev.state)) return prev;
    const full = filled(job.id) >= job.positions;
    const b = db.put('booking', { id, org: job.org, jobId: job.id, workerId: worker.id, state: full ? 'waitlisted' : state, initiatedBy: state === 'applied' ? 'worker' : 'hirer', days: job.days, advance: 0, payment: null });
    const target = state === 'applied' ? job.postedBy : worker.id;
    sms(target, `${state === 'applied' ? worker.name + ' applied for' : 'Work request:'} ${job.title}, ${job.date}, Rs ${job.rate}/day. Reply 1 = yes, 2 = no.`, full ? undefined : id);
    audit(db, c.user, `booking.${b.state}`, id);
    return b;
  };
  r.post('/rozgar/apply', (c, req) => {
    const job = db.get('job', req.body.jobId);
    const worker = db.get('user', req.body.workerId ?? c.user.id);
    if (!job?.open || job.direct || !worker?.profile) bad('Job or worker not found', 404);
    if (!workerSide(c.user, worker)) bad('You cannot apply for this worker', 403);
    if (job!.org === c.user.org || job!.org === worker!.org) bad('You cannot apply to your own job');
    return view(c, create(c, job!, worker!, 'applied'));
  });
  r.post('/rozgar/request', (c, req) => {
    const job = db.get('job', req.body.jobId), worker = db.get('user', req.body.workerId);
    if (!job?.open || !hirerSide(c.user, job) || !worker?.profile) bad('Job or worker not found', 404);
    if (worker!.id === c.user.id || worker!.mastriId === c.user.id) bad('You cannot be both hirer and worker side');
    return view(c, create(c, job!, worker!, 'requested'));
  });

  // A work offer to one chosen worker, with the terms written down. It becomes a booking only if accepted.
  r.post('/rozgar/offer', (c, req) => {
    allow(c.user, ...HIRERS);
    const worker = db.get('user', req.body.workerId);
    if (!worker?.profile?.available) bad('This worker is not available', 409);
    if (worker!.id === c.user.id || worker!.mastriId === c.user.id) bad('You cannot be both hirer and worker side');
    const job = jobFrom(c, { ...req.body, positions: 1 }, { direct: true, offeredTo: worker!.id });
    return view(c, create(c, job, worker!, 'requested'));
  });

  function respond(c: Ctx, bookingId: string, accept: boolean) {
    const b = db.get('booking', bookingId) ?? bad('Booking not found', 404);
    const booking = b as Doc, job = db.get('job', booking.jobId)!, w = db.get('user', booking.workerId)!;
    if (!['applied', 'requested', 'waitlisted'].includes(booking.state)) bad('This booking is no longer pending', 409);
    const allowed = booking.initiatedBy === 'worker' ? hirerSide(c.user, job) : workerSide(c.user, w);
    if (!allowed) bad('The other side has to answer this', 403);
    if (accept) {
      if (endOf(job.date, job.days) < today()) bad('This work date has passed', 409);
      if (filled(job.id) >= job.positions) bad('All positions are filled', 409);
      const clash = bookings().some((x) => {
        if (x.workerId !== w.id || x.id === booking.id || !LIVE.includes(x.state)) return false;
        const j = db.get('job', x.jobId)!;
        return j.date <= endOf(job.date, job.days) && job.date <= endOf(j.date, j.days);
      });
      if (clash) bad('Worker is already booked on these dates', 409);
    }
    const next = db.put('booking', { ...booking, state: accept ? 'confirmed' : 'declined', startCode: accept ? crypto.randomInt(1000, 9999).toString() : null } as Doc);
    sms(booking.initiatedBy === 'worker' ? w.id : job.postedBy, `${job.title}: ${accept ? 'CONFIRMED' : 'declined'}.`);
    // A contractor's confirmed booking joins its workforce register.
    if (accept && job.projectId && !db.list('worker', job.org).some((x) => x.phone === w.phone))
      db.put('worker', { org: job.org, name: w.name, phone: w.phone, skill: job.skill, rate: job.rate, mastri: '', linkedUser: w.id });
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

  r.get('/rozgar/bookings', (c) => bookings().filter((b) => {
    const job = db.get('job', b.jobId)!, w = db.get('user', b.workerId)!;
    return hirerSide(c.user, job) || workerSide(c.user, w);
  }).map((b) => view(c, b)));

  r.post('/rozgar/action', (c, req) => {
    const b = db.get('booking', req.body.bookingId) ?? bad('Booking not found', 404);
    const booking = b as Doc, job = db.get('job', booking.jobId)!, w = db.get('user', booking.workerId)!;
    const isW = workerSide(c.user, w), isH = hirerSide(c.user, job);
    if (!isW && !isH) bad('Booking not found', 404);
    const need = (cond: boolean) => { if (!cond) bad('This step is not allowed now', 409); };
    const action = req.body.action;
    let patch: Record<string, unknown> = {};
    if (action === 'start') { need(isW && booking.state === 'confirmed'); if (String(req.body.startCode) !== booking.startCode) bad('Wrong start code'); patch = { state: 'started' }; }
    else if (action === 'complete') { need(isH && booking.state === 'started'); patch = { state: 'completed' }; }
    else if (action === 'pay') { need(isH && booking.state === 'completed'); patch = { state: 'paid', payment: { amount: r2(num(req.body.amount, 'Amount', 1)), at: new Date().toISOString() } }; }
    else if (action === 'received') { need(isW && booking.state === 'paid'); patch = { state: 'closed' }; }
    else if (action === 'cancel') { need(['applied', 'requested', 'waitlisted', 'confirmed'].includes(booking.state)); patch = { state: 'cancelled', cancelledBy: isW ? 'worker' : 'hirer' }; }
    else if (action === 'noshow') { need(isH && booking.state === 'confirmed' && job.date <= today()); patch = { state: 'no-show' }; }
    else if (action === 'rate') {
      need(['completed', 'paid', 'closed'].includes(booking.state));
      patch = { [isW ? 'ratingByWorker' : 'ratingByHirer']: { stars: Math.round(num(req.body.stars, 'Stars', 1, 5)) } };
    } else if (action === 'complain') {
      db.put('complaint', { org: booking.org, bookingId: booking.id, by: c.user.id, text: str(req.body.text, 'Complaint', 1000), at: new Date().toISOString(), due: new Date(Date.now() + 30 * 86400e3).toISOString(), status: 'open' });
    } else bad('Unknown action');
    const next = db.put('booking', { ...booking, ...patch } as Doc);
    audit(db, c.user, `booking.${action}`, booking.id);
    return view(c, next);
  });
  r.get('/rozgar/complaints', (c) => db.list('complaint').filter((x) => x.by === c.user.id));
}
