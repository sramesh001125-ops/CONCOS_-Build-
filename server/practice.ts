// Invented records that give every agent something to find. Used by the walkthrough, and by an owner who wants to try the app.
import crypto from 'node:crypto';
import type { Router } from 'express';
import type { Db } from './db.ts';
import { later, allow, audit, bad } from './core.ts';

export const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
export type Call = (path: string, body?: unknown, token?: string) => Promise<any>;

export const caller = (port: number): Call => async (path, body, token) => {
  const res = await fetch(`http://127.0.0.1:${port}/api${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data: any = await res.json();
  if (!res.ok) throw new Error(`Practice data ${path}: ${data.error}`);
  return data;
};

/** Invented gathering places, labelled as such. They are written directly because no user can create that label. */
export function demoAddas(db: Db) {
  for (const [id, name, locality, landmark] of [['demo-adda-miyapur', 'Demo Adda Miyapur (fictional)', 'Miyapur', 'Invented crossroads'], ['demo-adda-kukatpally', 'Demo Adda Kukatpally (fictional)', 'Kukatpally', 'Invented bus stop']])
    if (!db.get('adda', id)) db.put('adda', { id, org: '-', addaNo: id.toUpperCase(), name, locality, landmark, city: 'Hyderabad', district: 'Hyderabad', state: 'Telangana', country: 'India', lat: null, lon: null, hours: '06:30 to 09:30', categories: 'Mason, Helper, Painter', coordinator: '', status: 'demonstration' });
}

/** Everything goes through the ordinary API, so all the normal rules apply. */
export async function seed(call: Call, owner: string, who: { pin: string; name: string; phones: string[]; more: string[] }) {
  const date = today(), { pin, name } = who;
  const [supPhone, keeperPhone, masonPhone, workerPhone, hirerPhone] = who.phones;
  const ago = (n: number) => new Date(Date.parse(date) - n * 864e5).toISOString().slice(0, 10);
  const ahead = (n: number) => ago(-n);
  const p = (await call('/projects', { name: `${name} House`, client: `${name} Client`, site: 'Miyapur', start: ago(60), end: ahead(200), value: 1500000, template: 'Residential' }, owner)).id;
  await call(`/boq/${p}`, { section: 'Brickwork', item: '9 inch wall', unit: 'cum', qty: 10, rate: 5000 }, owner);
  const w = (await call('/workers', { name: `${name} Mason`, phone: masonPhone, skill: 'Mason', rate: 600 }, owner)).id;
  await call('/attendance', { projectId: p, workerId: w, date, status: 'present', ot: 2 }, owner);
  await call('/team', { name: `${name} Supervisor`, phone: supPhone, pin, role: 'supervisor' }, owner);
  const keeper = await call('/team', { name: `${name} Storekeeper`, phone: keeperPhone, pin, role: 'storekeeper' }, owner);
  const keeperToken = (await call('/auth/login', { phone: keeperPhone, pin })).token;
  const me = (await call('/me', undefined, owner)).user.id;
  await call(`/stores/${p}/setup`, { keeperId: keeper.id, managerId: me, areaSqft: 1200, leadDays: 5 }, owner);
  const cement = 'cement-and-binding-ppc-cement', steel = 'steel-tmt-bar-12-mm';
  const confirm = async (view: any, wanted: string) => {
    const move = view.moves.find((m: any) => m.type === wanted && m.status === 'pending');
    for (const t of [owner, keeperToken]) {
      const texts = (await call('/rozgar/sms', undefined, t)).filter((m: any) => m.text.includes('Your code') && m.text.includes(move.no));
      await call('/stores/confirm', { id: move.id, code: /Your code (\d{6})/.exec(texts[0].text)![1] }, t);
    }
  };
  await confirm(await call(`/stores/${p}/move`, { type: 'opening', date: ago(10), lines: [{ itemId: cement, qty: 120 }, { itemId: steel, qty: 900 }] }, owner), 'opening');
  await confirm(await call(`/stores/${p}/move`, { type: 'issue', date: ago(2), lines: [{ itemId: cement, qty: 105 }, { itemId: steel, qty: 860 }], issuedTo: `${name} Mason` }, keeperToken), 'issue');
  await call(`/milestones/${p}`, { list: [{ name: 'Foundation', pct: 40 }, { name: 'Finishing', pct: 60 }] }, owner);
  // An approved measurement must cover the work before a bill can be certified.
  const wall = (await call(`/boq/${p}`, undefined, owner)).items[0];
  await call(`/boq/${p}`, { section: 'Concrete', item: 'RCC slab, cement concrete', unit: 'cum', qty: 20, rate: 8000 }, owner);
  const supToken = (await call('/auth/login', { phone: supPhone, pin })).token;
  const slab = (await call(`/boq/${p}`, undefined, owner)).items.find((i: any) => i.item.startsWith('RCC'));
  for (const [item, qty] of [[wall, 8], [slab, 8]] as const) {
    const book = await call(`/measure/${p}`, { boqId: item.id, location: 'Ground floor', date: ago(4), qty, evidence: 'Invented joint record' }, supToken);
    const mine = book.entries.find((e: any) => e.boqId === item.id && e.status === 'recorded');
    await call('/measure-step', { id: mine.id, to: 'checked' }, owner);
    await call('/measure-step', { id: mine.id, to: 'approved' }, owner);
  }
  const bill = await call(`/bills/${p}`, { workToDate: 100000, retentionPct: 5 }, owner);
  await call('/bill-certify', { id: bill.id }, owner);
  await call('/accounts/voucher', { requestId: 'sample-capital', kind: 'receipt', category: 'Owner capital', amount: 200000, date: ago(30), party: `${name} Owner` }, owner);
  await call('/accounts/voucher', { requestId: 'sample-fuel', kind: 'expense', category: 'Fuel', amount: 4200, date: ago(3), party: 'Fuel station', projectId: p, gstPct: 0 }, owner);
  await call('/accounts/voucher', { requestId: 'sample-hire', kind: 'expense', category: 'Equipment hire and repair', amount: 12000, date: ago(5), party: `${name} Equipment`, projectId: p, paid: 'later', gstPct: 18, tdsPct: 2 }, owner);
  await call('/accounts/budget', { projectId: p, category: 'Fuel', amount: 15000 }, owner);
  await call('/accounts/budget', { projectId: p, category: 'Materials', amount: 450000 }, owner);
  await call('/ledger', { date, memo: 'Cement purchase', lines: [{ account: 'Materials', debit: 5000 }, { account: 'Cash', credit: 5000 }] }, owner);
  await call(`/dpr/${p}`, { date: ago(1), note: 'Brickwork on ground floor.' }, owner);
  await call(`/reg/task/${p}`, { name: 'Brick masonry', start: ago(20), end: ago(2), progress: 60 }, owner);
  await call(`/reg/task/${p}`, { name: 'Internal painting', start: ahead(5), end: ahead(25), progress: 0, after: 'Brick masonry' }, owner);
  await call(`/reg/quality/${p}`, { area: 'Ground floor', check: 'Wall plumb', result: 'Fail' }, owner);
  await call(`/reg/safety/${p}`, { type: 'Near miss', date, detail: 'Loose plank on scaffold', severity: 'High', tempC: 41 }, owner);
  await call(`/reg/rfi/${p}`, { type: 'RFI', subject: 'Lintel level', to: 'Architect', due: ago(3), detail: 'Confirm lintel level at the front wall.' }, owner);
  await call(`/reg/drawing/${p}`, { number: 'A-101', name: 'Ground floor plan', revision: 'B', discipline: 'Architecture' }, owner);
  await call(`/reg/tender/${p}`, { title: 'Compound wall', client: `${name} Client`, dueDate: ahead(2), cost: 95000, price: 98000 }, owner);
  await call(`/reg/cash/${p}`, { direction: 'Receipt', party: `${name} Client`, amount: 50000, due: ahead(40), gstPct: 18, tdsPct: 1 }, owner);
  await call(`/reg/cash/${p}`, { direction: 'Payment', party: 'Cement dealer', amount: 70000, due: ahead(10) }, owner);
  await call('/reg/compliance/-', { item: 'Labour licence', number: `${name.toUpperCase()}-001`, validTill: ahead(12) }, owner);
  await call(`/reg/handover/${p}`, { item: 'As-built drawings' }, owner);
  const passed = Object.fromEntries(['licence', 'tax', 'safety', 'finance', 'legal'].map((k) => [k, { result: 'yes', evidence: 'Invented document' }]));
  for (const v of [`${name} Traders A`, `${name} Traders B`]) await call('/vendors', { name: v, checks: passed }, owner);
  await call(`/reg/quote/${p}`, { enquiry: 'Cement 200 bags', vendor: `${name} Traders A`, amount: 76000, leftOut: 'Unloading', leftOutCost: 2000, leadDays: 3, validTill: ahead(15) }, owner);
  await call(`/reg/quote/${p}`, { enquiry: 'Cement 200 bags', vendor: `${name} Traders B`, amount: 77000, leadDays: 4, validTill: ahead(15) }, owner);
  await call(`/reg/po/${p}`, { enquiry: 'Sand 2 loads', vendor: `${name} Traders B`, amount: 24000, due: ago(1) }, owner);
  const po = (await call(`/reg/po/${p}`, undefined, owner))[0];
  await call('/reg-step', { key: 'po', id: po.id, to: 'issued' }, owner);
  await call('/agent/settings', { minWage: 700 }, owner);
  const worker = await call('/auth/register-public', { role: 'worker', name: `${name} Worker`, phone: workerPhone, pin, skills: ['Mason', 'Painter'], area: 'Miyapur', rate: 800, adult: true, consent: true });
  const hirer = (await call('/auth/register-public', { role: 'hirer', name: `${name} Homeowner`, phone: hirerPhone, pin })).token;
  const job = await call('/rozgar/jobs', { title: 'Wall repair', skill: 'Mason', area: 'Miyapur', rate: 850, date: ahead(2) }, hirer);
  await call('/rozgar/request', { jobId: job.id, workerId: worker.user.id }, hirer);
  await call('/rozgar/jobs', { title: 'Compound wall plaster', skill: 'Mason', area: 'Miyapur', rate: 900, date: ahead(1) }, owner);
  const exchange = await exchangeSeed(call, owner, who, { p, worker, date, ahead });
  return { projectId: p, worker: worker.token as string, hirer, ...exchange };
}

/** Invented people, a mastri's team and a second employer for the Employment and Workforce Exchange. */
async function exchangeSeed(call: Call, owner: string, who: { pin: string; name: string; more: string[] }, x: { p: string; worker: any; date: string; ahead: (n: number) => string }) {
  const { pin, name } = who, { p, worker, date, ahead } = x;
  const [electricianPhone, plumberPhone, carpenterPhone, mastriPhone, member1, member2, industryPhone] = who.more;
  const join = (label: string, phone: string, role: string, more: object) => call('/auth/register-public', { role, name: `${name} ${label}`, phone, pin, adult: true, consent: true, ...more });
  const electrician = await join('Electrician', electricianPhone, 'worker', { skills: ['Electrician'], area: 'Kukatpally', rate: 950, experience: 8, certificates: 'Wireman permit (as stated)', travel: 'Can travel', locations: 'Patancheru, Miyapur', radius: 30, monthly: 24000 });
  await join('Plumber', plumberPhone, 'worker', { skills: ['Plumber'], area: 'Gachibowli', rate: 850, experience: 5, level: 'Skilled', travel: 'Local only' });
  const carpenter = await join('Carpenter', carpenterPhone, 'worker', { skills: ['Carpenter', 'Painter'], area: 'Warangal', rate: 800, experience: 11, travel: 'Can relocate', needsAccommodation: true });
  const mastri = await join('Mastri', mastriPhone, 'mastri', { skills: ['Mason'], area: 'Miyapur', rate: 1100, experience: 15, travel: 'Can travel' });
  const members = [];
  for (const [label, phone, skills, rate] of [['Team Mason', member1, ['Mason'], 850], ['Team Helper', member2, ['Helper'], 550]] as const)
    members.push(await call('/rozgar/assist', { name: `${name} ${label}`, phone, pin, skills, area: 'Miyapur', rate, experience: 4, adult: true, consent: true }, mastri.token));
  await call('/rozgar/team/invite', { workerId: carpenter.user.id }, mastri.token);
  const industry = (await call('/auth/register-org', { orgName: `${name} Industries`, name: `${name} Works Manager`, phone: industryPhone, pin })).token;
  await call('/rozgar/jobs', { title: 'Plant electrician', type: 'monthly', skill: 'Electrician', area: 'Patancheru', wage: 26000, date: ahead(7), days: 90, positions: 2, category: 'Industry', accommodation: false, transport: true, certificates: 'Wireman' }, industry);
  await call('/rozgar/jobs', { title: 'Warehouse door fitting', type: 'weekly', skill: 'Carpenter', area: 'Warangal', wage: 5400, date: ahead(5), days: 18, positions: 3, category: 'Industry', accommodation: true }, industry);
  await call('/rozgar/jobs', { title: 'Floor tiling, per square metre', type: 'piece-rate', skill: 'Tile layer', area: 'Kondapur', wage: 180, date: ahead(4), days: 6, positions: 2, category: 'Industry' }, industry);
  const brick = await call('/rozgar/jobs', { title: 'Brickwork team, first floor', type: 'contract', skill: 'Mason', area: 'Miyapur', wage: 900, date: ahead(6), days: 10, positions: 4, projectId: p, accommodation: false, transport: true, details: 'Eight hour day. Tools on site. Weekly payment.' }, owner);
  await call('/rozgar/quote', { jobId: brick.id, memberIds: members.map((m: any) => m.id), rate: 880, notes: 'Two from my team.' }, mastri.token);
  await call('/rozgar/saved', { kind: 'worker', ref: electrician.user.id }, owner);
  await call('/rozgar/saved', { kind: 'search', ref: 'Mason nearby', name: 'Mason nearby', filter: { skill: 'Mason', km: 10 } }, worker.token);
  await call('/rozgar/saved', { kind: 'job', ref: brick.id }, worker.token);
  // One finished link from the exchange to a project: booking, attendance and approved wage.
  const offer = await call('/rozgar/offer', { workerId: worker.user.id, title: 'Slab shuttering support', skill: 'Mason', area: 'Miyapur', wage: 800, date, days: 1, projectId: p, details: 'One day, paid with the weekly wages.' }, owner);
  await call('/rozgar/respond', { bookingId: offer.id, accept: true }, worker.token);
  const linked = (await call('/workers', undefined, owner)).find((w: any) => w.linkedUser === worker.user.id);
  const attended = await call('/attendance', { projectId: p, workerId: linked.id, date, status: 'present' }, owner);
  await call('/attendance/approve', { items: [attended] }, owner);
  // Availability at an invented adda, a made-up payment preference and one part payment awaiting the worker's reply.
  await call('/rozgar/day', { status: 'week', addaId: 'demo-adda-miyapur', hours: '8am to 5pm' }, worker.token);
  await call('/pay/prefs', { method: 'upi', upiId: 'sample.worker@demo' }, worker.token);
  await call('/payments', { workerId: linked.id, amount: 400, method: 'upi', reference: `DEMO-${Date.now()}`, note: 'Invented record', requestId: `sample-pay-${linked.id}` }, owner);
  return { mastri: mastri.token as string, industry };
}

export function practiceRoutes(db: Db, router: Router) {
  router.post('/practice', later(db, async (c, req) => {
    allow(c.user, 'owner');
    if (db.list('project', c.user.org).length) bad('Practice data can be added only to an empty company', 409);
    const pin = String(crypto.randomInt(100000, 1000000));
    const used = new Set(db.list('user').map((u) => u.phone));
    const phones: string[] = [];
    while (phones.length < 12) { const n = `6${crypto.randomInt(100000000, 1000000000)}`; if (!used.has(n)) { phones.push(n); used.add(n); } }
    demoAddas(db);
    await seed(caller(req.socket.localPort!), req.headers.authorization!.replace(/^Bearer /, ''), { pin, name: 'Practice', phones: phones.slice(0, 5), more: phones.slice(5) });
    audit(db, c.user, 'practice.added', c.user.org, null, {});
    return { pin, logins: { supervisor: phones[0], storekeeper: phones[1], worker: phones[3], homeowner: phones[4], mastri: phones[8], secondEmployer: phones[11] } };
  }));
}
