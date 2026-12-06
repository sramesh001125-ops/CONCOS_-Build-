// The v3.3 acceptance tests for the Employment and Workforce Exchange, with fictional people.
// Each check records what was expected and what the running server actually answered.
// `EXCHANGE_REPORT=1 npm test` writes docs/exchange-test-report.md from those answers.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../server/db.ts';
import { createApp } from '../server/app.ts';
import { snapshot, recover } from '../server/backup.ts';

const dir = mkdtempSync(path.join(os.tmpdir(), 'exchange-')), file = path.join(dir, 'data.sqlite');
let db: any, server: any, base = '';
const listen = async () => { db = await openDb(file); server = createApp(db, file).listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}/api`; };
before(listen);
const rows: { no: number; check: string; expected: string; observed: string; pass: boolean }[] = [];
after(() => {
  server.close(); rmSync(dir, { recursive: true, force: true });
  if (!process.env.EXCHANGE_REPORT) return;
  const cell = (s: string) => s.replace(/\|/g, '/').replace(/\n/g, ' ');
  writeFileSync('docs/exchange-test-report.md', `# Employment and Workforce Exchange: functional test report

Version 4.2. Run on ${now} (India time) with \`EXCHANGE_REPORT=1 npm test\`, against the real server and a database file, with invented people.
The "observed" column is what the server answered in that run.

**Result: ${rows.filter((r) => r.pass).length} of ${rows.length} checks passed.**

| Spec test | Check | Expected | Observed | Result |
|---|---|---|---|---|
${rows.map((r) => `| ${r.no} | ${cell(r.check)} | ${cell(r.expected)} | ${cell(r.observed)} | ${r.pass ? 'Pass' : 'FAIL'} |`).join('\n')}

## Not covered by this automated run

- Test 15 (complete, non-blank PDF walkthrough) needs a browser. It is made by the app's "Make a fresh PDF" button; the result of the last run is in docs/walkthrough-check.md.
- Nothing was tested on a physical phone or inside Google AI Studio.
- No real SMS, phone verification or payment settlement exists to test.
`);
});

function check(no: number, what: string, expected: unknown, observed: unknown) {
  const e = JSON.stringify(expected), o = JSON.stringify(observed);
  rows.push({ no, check: what, expected: e, observed: o ?? 'nothing', pass: e === o });
  assert.deepEqual(observed, expected, `test ${no}: ${what}`);
}
async function call(p: string, body?: unknown, token?: string) {
  const res = await fetch(base + p, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: (await res.json()) as any };
}
const ok = async (p: string, b?: unknown, t?: string) => { const r = await call(p, b, t); assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.data)}`); return r.data; };
const now = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const day = (n: number) => new Date(Date.parse(now) + n * 864e5).toISOString().slice(0, 10);
let phone = 9812300000;
const nextPhone = () => String(++phone);
const pin = '123456';
const people: Record<string, { token: string; id: string; phone: string }> = {};
const names = (list: any[]) => list.map((x) => x.name).sort();

async function register(name: string, role: 'worker' | 'mastri', more: object) {
  const mobile = nextPhone();
  const r = await ok('/auth/register-public', { role, name, phone: mobile, pin, adult: true, consent: true, ...more });
  people[name] = { token: r.token, id: r.user.id, phone: mobile };
}
async function company(name: string) {
  const mobile = nextPhone();
  const token = (await ok('/auth/register-org', { orgName: name, name: `${name} Owner`, phone: mobile, pin })).token;
  people[name] = { token, id: '', phone: mobile };
}
const requirement = (token: string, extra: object) => ok('/rozgar/jobs', { title: 'Work', skill: 'Mason', area: 'Miyapur', wage: 900, date: day(3), days: 5, positions: 1, ...extra }, token);
const bookingsOf = async (who: string) => ok('/rozgar/bookings', undefined, people[who].token);

test('1-3: workers, a consenting mastri team, two companies', async () => {
  await register('Asha Mason', 'worker', { skills: ['Mason', 'Painter'], area: 'Miyapur', rate: 850, experience: 6 });
  await register('Bala Electrician', 'worker', { skills: ['Electrician'], area: 'Kukatpally', rate: 950, experience: 9, certificates: 'Wireman permit' });
  await register('Chand Carpenter', 'worker', { skills: ['Carpenter'], area: 'Warangal', rate: 800, experience: 4, travel: 'Can relocate' });
  await register('Devi Helper', 'worker', { skills: ['Helper'], area: 'Miyapur', rate: 500 });
  await register('Hidden Worker', 'worker', { skills: ['Mason'], area: 'Miyapur', rate: 700 });
  await ok('/rozgar/profile', { skills: ['Mason'], area: 'Miyapur', rate: 700, searchable: false }, people['Hidden Worker'].token);
  check(1, 'Workers registered in separate accounts can each sign in', [200, 200, 200], await Promise.all(['Asha Mason', 'Bala Electrician', 'Chand Carpenter'].map(async (n) => (await call('/auth/login', { phone: people[n].phone, pin })).status)));
  const profile = await ok('/rozgar/profile', undefined, people['Bala Electrician'].token);
  check(1, 'Profile has a worker ID, and the phone is not claimed as verified', [true, false], [/^BC-W-[0-9A-Z]{6}$/.test(profile.workerNo), profile.phoneVerified]);

  await register('Mahesh Mastri', 'mastri', { skills: ['Mason'], area: 'Miyapur', rate: 1100, experience: 15 });
  const mastri = people['Mahesh Mastri'].token;
  await ok('/rozgar/team/invite', { workerId: people['Devi Helper'].id }, mastri);
  check(2, 'An invited worker is not a team member before agreeing', ['invited'], (await ok('/rozgar/team', undefined, mastri)).map((m: any) => m.membership));
  const invitedJob = await ok('/auth/register-org', { orgName: 'Early Co', name: 'E', phone: nextPhone(), pin });
  const early = await requirement(invitedJob.token, { skill: 'Helper', date: day(40) });
  check(2, 'The mastri cannot apply for a worker who has not consented', 403, (await call('/rozgar/apply', { jobId: early.id, workerId: people['Devi Helper'].id }, mastri)).status);
  await ok('/rozgar/team/respond', { mastriId: people['Mahesh Mastri'].id, accept: true, delegate: true }, people['Devi Helper'].token);
  check(2, 'After the worker accepts, membership is active', ['active'], (await ok('/rozgar/team', undefined, mastri)).map((m: any) => m.membership));
  const assisted = await ok('/rozgar/assist', { name: 'Eshwar Mason', phone: nextPhone(), pin, skills: ['Mason'], area: 'Miyapur', rate: 800, adult: true, consent: true }, mastri);
  people['Eshwar Mason'] = { token: (await ok('/auth/login', { phone: assisted.phone ?? String(phone), pin })).token, id: assisted.id, phone: String(phone) };
  check(2, 'Assisted registration records a team of two', 2, (await ok('/rozgar/team', undefined, mastri)).length);

  await company('North Builders'); await company('South Constructions');
  for (const c of ['North Builders', 'South Constructions']) await ok('/projects', { name: `${c} site`, client: 'C', site: 'Uppal', start: day(-1), end: day(90), value: 100000, template: 'Residential' }, people[c].token);
  check(3, 'Two independent companies each see only their own project', [['North Builders site'], ['South Constructions site']], await Promise.all(['North Builders', 'South Constructions'].map(async (c) => names(await ok('/projects', undefined, people[c].token)))));
});

test('4, 5: platform-wide worker search and job search', async () => {
  const north = people['North Builders'].token;
  const search = (qs: string) => ok(`/rozgar/workers?${qs}`, undefined, north);
  check(4, 'A company finds consenting workers registered outside it', ['Asha Mason', 'Eshwar Mason', 'Mahesh Mastri'], names(await search('skills=Mason')));
  check(4, 'A worker who withdrew search consent is not listed', false, (await search('')).some((w: any) => w.name === 'Hidden Worker'));
  check(4, 'Filter by two skills', ['Asha Mason'], names(await search('skills=Mason,Painter')));
  check(4, 'Filter by distance (5 km of Kukatpally, electrician)', ['Bala Electrician'], names(await search('skills=Electrician&area=Kukatpally&km=5')));
  check(4, 'Filter by experience, highest wage and certificate', [['Bala Electrician'], [], ['Bala Electrician']], [names(await search('years=8&skills=Electrician')), names(await search('skills=Electrician&max=900')), names(await search('certificate=wireman'))]);
  check(4, 'Filter for mastri-led teams of at least three', ['Mahesh Mastri'], names(await search('kind=team&team=3')));
  const text = JSON.stringify(await search(''));
  check(11, 'Search results carry no phone number, PIN or consent record', [false, false, false], [Object.values(people).some((p) => text.includes(p.phone)), text.includes('"pin"'), text.includes('consentAt')]);

  const south = people['South Constructions'].token;
  await requirement(south, { title: 'Local plaster', wage: 900 });
  await requirement(south, { title: 'Warangal roof', skill: 'Carpenter', area: 'Warangal', type: 'weekly', wage: 5400, accommodation: true, date: day(10), days: 12 });
  await requirement(south, { title: 'Low paid brickwork', area: 'Uppal', wage: 550, date: day(12) });
  const jobs = async (qs: string) => (await ok(`/rozgar/jobs?${qs}`, undefined, people['Asha Mason'].token)).map((j: any) => j.title).filter((t: string) => t !== 'Work').sort();
  check(5, 'Jobs by skill', ['Local plaster', 'Low paid brickwork'], await jobs('skill=Mason'));
  check(5, 'Jobs by distance from the worker\'s area (10 km)', ['Local plaster'], await jobs('km=10'));
  check(5, 'Jobs by minimum wage', ['Local plaster', 'Warangal roof'], await jobs('min=800'));
  check(5, 'Jobs by type, accommodation and outstation', ['Warangal roof'], await jobs('type=weekly&accommodation=1&reach=outstation'));
  check(5, 'Jobs by commencement date (availability)', ['Low paid brickwork', 'Warangal roof'], await jobs(`from=${day(9)}`));
  const roof = (await ok('/rozgar/jobs', undefined, south)).find((j: any) => j.title === 'Warangal roof');
  check(5, 'A weekly wage is shown as stated, with a day figure for comparison', [5400, 'week', 900], [roof.wage, roof.wageUnit, roof.rate]);
});

test('6, 7, 12: shortlist without a job, invitation, acceptance and notifications', async () => {
  const north = people['North Builders'].token, asha = people['Asha Mason'];
  await ok('/rozgar/saved', { kind: 'worker', ref: asha.id }, north);
  check(6, 'A company with no posted job can shortlist a worker', [0, 1], [(await ok('/rozgar/jobs', undefined, north)).filter((j: any) => j.mine).length, (await ok('/rozgar/saved', undefined, north)).length]);
  await ok('/rozgar/saved', { kind: 'search', ref: 'near me', name: 'near me', filter: { skill: 'Mason', km: 10 }, alert: true }, asha.token);
  const offer = await ok('/rozgar/offer', { workerId: asha.id, title: 'Boundary wall', skill: 'Mason', area: 'Miyapur', wage: 900, date: day(5), days: 3, details: 'Eight hours, weekly pay' }, north);
  check(7, 'An offer carries written terms and waits for the worker', ['requested', 900, null], [offer.state, offer.job.wage, offer.worker.phone]);
  check(7, 'The employer cannot accept its own invitation', 403, (await call('/rozgar/respond', { bookingId: offer.id, accept: true }, north)).status);
  const accepted = await ok('/rozgar/respond', { bookingId: offer.id, accept: true }, asha.token);
  check(7, 'The worker accepts; both acceptances are recorded', ['confirmed', true, true], [accepted.state, !!accepted.accepted.hirer, !!accepted.accepted.worker]);
  check(7, 'Phone numbers are shared only after confirmation', asha.phone, (await bookingsOf('North Builders')).find((b: any) => b.id === offer.id).worker.phone);
  const notices = async (t: string) => (await ok('/notices', undefined, t)).items.map((n: any) => n.text).join(' ');
  check(12, 'The worker was notified of the invitation, the employer of the acceptance', [true, true], [(await notices(asha.token)).includes('Boundary wall'), (await notices(north)).includes('confirmed')]);
  await requirement(people['South Constructions'].token, { title: 'Alert plaster', date: day(30) });
  check(12, 'A matching new job raises an alert', true, (await notices(asha.token)).includes('Alert plaster'));
  await ok('/rozgar/availability', { available: false }, asha.token);
  await ok('/rozgar/availability', { available: true }, asha.token);
  check(12, 'The employer who shortlisted hears the worker is available again', true, (await notices(north)).includes('Asha Mason is available again'));
  await ok('/notices/settings', { on: false }, asha.token);
  await requirement(people['South Constructions'].token, { title: 'After opt-out', date: day(35) });
  check(12, 'After opt-out, a new job does not appear in notifications', false, (await notices(asha.token)).includes('After opt-out'));
  check(12, 'SMS records are marked as simulated', true, (await ok('/rozgar/sms', undefined, asha.token)).every((m: any) => m.simulated));
});

test('8, 9: whole team, quotation, bulk invitations, overlaps and vacancy limits', async () => {
  const north = people['North Builders'].token, south = people['South Constructions'].token, mastri = people['Mahesh Mastri'];
  const team = await ok('/rozgar/offer-team', { mastriId: mastri.id, title: 'Slab team', skill: 'Mason', area: 'Miyapur', wage: 900, date: day(20), days: 4 }, north);
  check(8, 'One offer invites the mastri and both members', 3, team.invited);
  for (const who of ['Mahesh Mastri', 'Devi Helper', 'Eshwar Mason']) await ok('/rozgar/respond', { bookingId: `${team.jobId}_${people[who].id}`, accept: true }, people[who].token);
  check(8, 'The whole team is confirmed after each acceptance', 3, (await bookingsOf('North Builders')).filter((b: any) => b.jobId === team.jobId && b.state === 'confirmed').length);

  const clash = await ok('/rozgar/offer', { workerId: people['Eshwar Mason'].id, title: 'Same days', skill: 'Mason', area: 'Miyapur', wage: 950, date: day(21), days: 1 }, south);
  const refused = await call('/rozgar/respond', { bookingId: clash.id, accept: true }, people['Eshwar Mason'].token);
  check(9, 'An overlapping booking is refused', [409, 'Worker is already booked on these dates'], [refused.status, refused.data.error]);
  await ok('/rozgar/profile', { skills: ['Electrician'], area: 'Kukatpally', rate: 950, experience: 9, certificates: 'Wireman permit', blocked: [[day(50), day(55)]] }, people['Bala Electrician'].token);
  const busy = await ok('/rozgar/offer', { workerId: people['Bala Electrician'].id, title: 'Blocked days', skill: 'Electrician', area: 'Kukatpally', wage: 950, date: day(52) }, south);
  check(9, 'A booking on dates the worker blocked is refused', 409, (await call('/rozgar/respond', { bookingId: busy.id, accept: true }, people['Bala Electrician'].token)).status);

  const two = await requirement(south, { title: 'Two places', date: day(60), positions: 2 });
  const invited = await ok('/rozgar/invite-many', { jobId: two.id, workerIds: [people['Asha Mason'].id, mastri.id, people['Eshwar Mason'].id] }, south);
  check(9, 'Bulk invitation reaches three workers for two places', 3, invited.length);
  const answers = [];
  for (const who of ['Asha Mason', 'Mahesh Mastri', 'Eshwar Mason']) answers.push((await call('/rozgar/respond', { bookingId: `${two.id}_${people[who].id}`, accept: true }, people[who].token)).status);
  check(9, 'Only two can be confirmed', [200, 200, 409], answers);

  const crew = await requirement(south, { title: 'Quoted crew', date: day(70), positions: 2 });
  await ok('/rozgar/quote', { jobId: crew.id, memberIds: [people['Devi Helper'].id, people['Eshwar Mason'].id], rate: 880, notes: 'Two workers' }, mastri.token);
  check(8, 'A mastri cannot quote for someone outside the team', 403, (await call('/rozgar/quote', { jobId: crew.id, memberIds: [people['Asha Mason'].id], rate: 880 }, mastri.token)).status);
  // Devi allows Mason work from Rs 800 without being asked again; Eshwar keeps the default and confirms for himself.
  await ok('/rozgar/team/respond', { mastriId: mastri.id, accept: true, delegate: true, limits: { skills: ['Mason'], minRate: 800 } }, people['Devi Helper'].token);
  const [quote] = await ok('/rozgar/quotes', undefined, south);
  await ok('/rozgar/quote/decide', { quoteId: quote.id, action: 'accept' }, south);
  const crewBookings = (await bookingsOf('South Constructions')).filter((b: any) => b.jobId === crew.id);
  const byName = (n: string) => crewBookings.find((b: any) => b.worker.name === n);
  check(8, 'An accepted quotation confirms only the member who delegated; the other must confirm', ['confirmed', 'requested', 880, 880], [byName('Devi Helper').state, byName('Eshwar Mason').state, ...crewBookings.map((b: any) => b.job.rate)]);
  check(8, 'The member without delegation confirms his own place', 'confirmed', (await ok('/rozgar/respond', { bookingId: byName('Eshwar Mason').id, accept: true }, people['Eshwar Mason'].token)).state);
  await ok('/rozgar/team/respond', { mastriId: mastri.id, accept: true, delegate: true, limits: { skills: ['Mason'], minRate: 2000 } }, people['Devi Helper'].token);
  const cheap = await requirement(south, { title: 'Below her limit', date: day(80), positions: 1 });
  check(8, 'A mastri cannot apply below the wage a worker set', 403, (await call('/rozgar/apply', { jobId: cheap.id, workerId: people['Devi Helper'].id }, mastri.token)).status);
});

test('10: booking links to the project, attendance, wages, earnings and payment records', async () => {
  const north = people['North Builders'].token, chand = people['Chand Carpenter'];
  const project = (await ok('/projects', { name: 'North Tower', client: 'C', site: 'Miyapur', start: day(-5), end: day(100), value: 900000, template: 'Residential' }, north)).id;
  const job = await requirement(north, { title: 'Door frames', skill: 'Carpenter', wage: 800, date: now, days: 2, projectId: project });
  const applied = await ok('/rozgar/apply', { jobId: job.id }, chand.token);
  const before = await ok('/rozgar/recruitment', undefined, north);
  check(10, 'Recruitment dashboard counts the application and shortage', [1, 1], [before.vacancies.find((v: any) => v.id === job.id).applications, before.vacancies.find((v: any) => v.id === job.id).shortage]);
  await ok('/rozgar/respond', { bookingId: applied.id, accept: true }, north);
  const register_ = await ok('/workers', undefined, north);
  const linked = register_.find((w: any) => w.linkedUser === chand.id);
  check(10, 'The worker joins the project workforce register', [true, [project]], [!!linked, linked?.projects]);
  check(11, 'Another company does not see this private register', 0, (await ok('/workers', undefined, people['South Constructions'].token)).length);
  const mark = await ok('/attendance', { projectId: project, workerId: linked.id, date: now, status: 'present' }, north);
  check(10, 'Attendance is calculated at the agreed wage', 800, mark.wage);
  await ok('/attendance/approve', { items: [mark] }, north);
  let [mine] = await ok('/rozgar/earnings', undefined, chand.token);
  check(10, 'Worker earnings as [outstanding, paid] before any payment record', [800, 0], [mine.outstanding, mine.paid]);
  check(10, 'No payment is recorded until the employer records one', null, (await bookingsOf('Chand Carpenter')).find((b: any) => b.id === applied.id).payment);
  await ok('/payments', { workerId: linked.id, amount: 800, date: now, requestId: 'exchange-pay-1' }, north);
  [mine] = await ok('/rozgar/earnings', undefined, chand.token);
  check(10, 'Worker earnings as [paid, outstanding] after a manual payment record', [800, 0], [mine.paid, mine.outstanding]);
});

test('11: privacy and tenant isolation', async () => {
  const south = people['South Constructions'].token, north = people['North Builders'].token;
  check(11, 'A company cannot see another company\'s bookings', false, (await ok('/rozgar/bookings', undefined, south)).some((b: any) => b.job.title === 'Door frames'));
  const door = (await ok('/rozgar/bookings', undefined, north)).find((b: any) => b.job.title === 'Door frames');
  check(11, 'A company cannot act on another company\'s booking', 404, (await call('/rozgar/action', { bookingId: door.id, action: 'cancel' }, south)).status);
  check(11, 'A company cannot match workers against another company\'s requirement', 404, (await call(`/rozgar/match/${door.jobId}`, undefined, south)).status);
  check(11, 'A worker cannot open the workforce directory', 403, (await call('/rozgar/workers', undefined, people['Asha Mason'].token)).status);
  check(11, 'Without signing in, nothing is returned', 401, (await call('/rozgar/workers')).status);
  const open = await ok('/rozgar/jobs', undefined, people['Asha Mason'].token);
  check(11, 'Job listings do not carry the employer\'s organisation or project ids', false, open.some((j: any) => j.org || j.projectId));
});

test('13, 14: records survive a restart, and can be backed up and restored', async () => {
  const north = people['North Builders'].token;
  const count = async () => ({ bookings: (await ok('/rozgar/bookings', undefined, north)).length, workers: (await ok('/rozgar/workers', undefined, north)).length, saved: (await ok('/rozgar/saved', undefined, north)).length });
  const was = await count();
  server.closeAllConnections(); await new Promise((r) => server.close(r)); db.flush(); await listen();
  check(13, 'After a server restart the same sign-in sees the same records', was, await count());

  const copy = await ok('/backup/export', undefined, north);
  const kinds = new Set(copy.records.map((r: any) => r.kind));
  check(14, 'The company backup holds its requirements, bookings and shortlist, without start codes', [true, true, true, false], [kinds.has('job'), kinds.has('booking'), kinds.has('saved'), JSON.stringify(copy).includes('startCode')]);
  const booking = copy.records.find((r: any) => r.kind === 'booking');
  db.del('booking', booking.doc.id);
  const restored = await ok('/backup/restore', copy, north);
  check(14, 'Restore brings back the deleted booking and overwrites nothing', [1, true], [restored.added, !!db.get('booking', booking.doc.id)]);

  db.flush(); const name = snapshot(file);
  server.closeAllConnections(); await new Promise((r) => server.close(r)); unlinkSync(file);
  const back = recover(file); await listen();
  check(14, 'A lost database file is recovered from the newest server copy', [true, true, was], [!!name && back === name, existsSync(file), await count()]);
});

test('v4: adda records, daily availability with expiry, and what a mastri may see', async () => {
  const north = people['North Builders'].token, asha = people['Asha Mason'];
  const added = await ok('/addas', { name: 'Test Circle Adda', state: 'Telangana', district: 'Medchal', city: 'Hyderabad', locality: 'Miyapur' }, north);
  const adda = added.addas.find((a: any) => a.name === 'Test Circle Adda');
  check(16, 'A newly listed adda is user-reported, never verified', 'user-reported', adda.status);
  check(16, 'A company that is not the platform administrator cannot verify it', 403, (await call('/addas/verify', { id: adda.id }, north)).status);
  check(17, 'Before declaring, the worker is not in "available tomorrow"', false, (await ok(`/rozgar/workers?on=${day(1)}`, undefined, north)).some((w: any) => w.name === 'Asha Mason'));
  const mine = await ok('/rozgar/day', { status: 'tomorrow', addaId: adda.id }, asha.token);
  check(17, 'Declaring tomorrow records the date and an expiry', [day(1), true], [mine.day.from, mine.day.expiresAt > new Date().toISOString()]);
  check(17, 'The employer finds her for tomorrow at that adda', ['Asha Mason'], names(await ok(`/rozgar/workers?on=${day(1)}&adda=${adda.id}`, undefined, north)));
  const stored = db.get('user', asha.id)!;
  db.put('user', { ...stored, profile: { ...stored.profile, day: { ...stored.profile.day, expiresAt: new Date(Date.now() - 1000).toISOString() } } });
  check(17, 'An expired statement no longer counts', [], names(await ok(`/rozgar/workers?on=${day(1)}&adda=${adda.id}`, undefined, north)));
  const team = await ok('/rozgar/earnings', undefined, people['Mahesh Mastri'].token);
  check(18, 'Without separate consent the mastri sees no member earnings', ['Mahesh Mastri'], team.map((x: any) => x.name));
});
