// Stores: indent, receipt, issue and correction. Stock changes only after BOTH the store in-charge
// and the manager enter the separate code sent to each of them (practice SMS).
import crypto from 'node:crypto';
import type { Router } from 'express';
import type { Db, Doc } from './db.ts';
import { route, own, allow, audit, bad, str, num, date, STAFF, type Ctx } from './core.ts';
import { byProject } from './construction.ts';
import { MATERIALS, NORMS, type Material } from '../shared/materials.ts';
import { available, balance, forecast, register, addDays, type Move, type MoveType } from '../shared/stock.ts';
import { r2 } from '../shared/rules.ts';

export const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

export const setupOf = (db: Db, pid: string): any => db.get('storeSetup', `st_${pid}`) ?? { areaSqft: 0, leadDays: 7, progress: 0, norms: {}, minLevels: {}, custom: [] };
const itemsOf = (setup: any): Material[] => [...MATERIALS, ...(setup.custom ?? [])];

export function storeForecast(c: Ctx, pid: string) {
  const project = own(c, 'project', pid);
  const s = setupOf(c.db, pid);
  return forecast({ moves: byProject(c, 'move', pid) as unknown as Move[], items: itemsOf(s), today: todayIST(), projectEnd: project.end,
    areaSqft: s.areaSqft, leadDays: s.leadDays, progress: s.progress, norms: s.norms, minLevels: s.minLevels });
}

export function storesRoutes(db: Db, router: Router) {
  const r = route(db, router);
  const name = (id?: string) => (id ? db.get('user', id)?.name ?? '(not in team)' : '');

  const sms = (userId: string, text: string) =>
    db.put('sms', { org: '-', userId, text, code: null, bookingId: null, at: new Date().toISOString(), simulated: true });

  // Codes and attempt counters never leave the server.
  const safeMove = (c: Ctx, m: Doc) => {
    const { codes, tries, ...rest } = m;
    return { ...rest, waitingFor: m.status === 'pending' ? m.approvers.filter((u: string) => !m.confirmed.includes(u)).map(name) : [],
      confirmedBy: m.confirmed.map(name), myTurn: m.status === 'pending' && m.approvers.includes(c.user.id) && !m.confirmed.includes(c.user.id) };
  };

  const team = (c: Ctx, id: unknown, roles: string[], what: string) => {
    const u = typeof id === 'string' ? db.get('user', id) : undefined;
    if (!u || u.org !== c.user.org || !roles.includes(u.role)) bad(`Choose ${what} from your team`);
    return u!.id;
  };

  const view = (c: Ctx, pid: string) => {
    allow(c.user, ...STAFF);
    own(c, 'project', pid);
    const s = setupOf(db, pid);
    const items = itemsOf(s);
    const moves = byProject(c, 'move', pid);
    const t = todayIST();
    const used = new Set(moves.filter((m) => m.status === 'confirmed').flatMap((m) => m.lines.map((l: any) => l.itemId)));
    return {
      today: t,
      setup: { ...s, keeperName: name(s.keeperId), managerName: name(s.managerId) },
      ready: [s.keeperId, s.managerId].every((u) => u && db.get('user', u)?.org === c.user.org),
      items,
      people: db.list('user', c.user.org).map((u) => ({ id: u.id, name: u.name, role: u.role })),
      stock: items.filter((i) => used.has(i.id)).map((i) => ({ ...i, ...register(moves as unknown as Move[], i.id, t) })),
      indents: byProject(c, 'indent', pid).sort((a, b) => b.no - a.no).map((i) => ({ ...i, canDecide: i.status === 'submitted' && ['owner', 'manager'].includes(c.user.role) && i.raisedBy !== c.user.id })),
      moves: moves.sort((a, b) => b.no - a.no).slice(0, 100).map((m) => safeMove(c, m)),
      forecast: storeForecast(c, pid),
    };
  };

  r.get('/stores/:pid', (c, req) => view(c, String(req.params.pid)));
  r.get('/stores/:pid/register/:date', (c, req) => {
    allow(c.user, ...STAFF);
    const pid = String(req.params.pid);
    own(c, 'project', pid);
    const d = date(req.params.date);
    const moves = byProject(c, 'move', pid) as unknown as Move[];
    return itemsOf(setupOf(db, pid)).map((i) => ({ item: i.name, unit: i.unit, ...register(moves, i.id, d) }))
      .filter((x) => x.opening || x.closing || x.received || x.issued || x.returned || x.adjusted);
  });

  r.post('/stores/:pid/setup', (c, req) => {
    allow(c.user, 'owner', 'manager');
    const pid = String(req.params.pid);
    own(c, 'project', pid);
    const b = req.body, before = setupOf(db, pid);
    const keeperId = team(c, b.keeperId, ['owner', 'manager', 'engineer', 'supervisor', 'storekeeper'], 'the store in-charge');
    const managerId = team(c, b.managerId, ['owner', 'manager'], 'a manager or owner');
    if (keeperId === managerId) bad('Store in-charge and manager must be two different people');
    const changesPeople = before.keeperId && (before.keeperId !== keeperId || before.managerId !== managerId);
    if (changesPeople && c.user.role !== 'owner') bad('Only the owner can change the responsible persons', 403);
    if (changesPeople && byProject(c, 'move', pid).some((m) => m.status === 'pending')) bad('Confirm or cancel waiting entries before changing the persons', 409);
    const norms: Record<string, number> = {};
    for (const k of Object.keys(NORMS)) if (b.norms?.[k] !== undefined && b.norms[k] !== '') norms[k] = num(b.norms[k], `${k} per sq ft`, 0, 1000);
    const next = db.put('storeSetup', { ...before, id: `st_${pid}`, org: c.user.org, projectId: pid, keeperId, managerId,
      areaSqft: num(b.areaSqft, 'Built-up area (sq ft)', 0, 1e8), leadDays: num(b.leadDays ?? 7, 'Days to get supply', 0, 180),
      progress: num(b.progress || 0, 'Work progress %', 0, 100), norms: { ...before.norms, ...norms } });
    audit(db, c.user, 'stores.setup', pid, before, next);
    return view(c, pid);
  });

  r.post('/stores/:pid/item', (c, req) => {
    allow(c.user, 'owner', 'manager', 'engineer', 'storekeeper');
    const pid = String(req.params.pid);
    own(c, 'project', pid);
    const s = setupOf(db, pid), b = req.body;
    if (b.itemId) {
      if (!itemsOf(s).some((i) => i.id === b.itemId)) bad('Choose a material');
      s.minLevels = { ...s.minLevels, [b.itemId]: num(b.min, 'Minimum level') };
    } else {
      const n = str(b.name, 'Material name', 60), unit = str(b.unit, 'Unit', 15);
      if (itemsOf(s).some((i) => i.name.toLowerCase() === n.toLowerCase())) bad('This material is already in the list', 409);
      if ((s.custom ?? []).length >= 200) bad('Too many custom materials');
      s.custom = [...(s.custom ?? []), { id: `own-${db.id().slice(0, 8)}`, cat: 'My materials', name: n, unit }];
    }
    db.put('storeSetup', { ...s, id: `st_${pid}`, org: c.user.org, projectId: pid });
    audit(db, c.user, 'stores.item', pid, null, b);
    return view(c, pid);
  });

  const linesFrom = (c: Ctx, pid: string, raw: unknown, signedOk = false) => {
    if (!Array.isArray(raw) || !raw.length || raw.length > 60) bad('Tick at least one material and give its quantity');
    const items = itemsOf(setupOf(db, pid)), seen = new Set<string>();
    return (raw as any[]).map((l) => {
      const item = items.find((i) => i.id === l?.itemId) ?? bad('Unknown material');
      if (seen.has((item as Material).id)) bad(`${(item as Material).name} is listed twice`);
      seen.add((item as Material).id);
      const qty = r2(num(l.qty, `Quantity of ${(item as Material).name}`, signedOk ? -1e9 : 0, 1e9));
      if (qty === 0) bad(`Quantity of ${(item as Material).name} cannot be zero`);
      return { itemId: (item as Material).id, name: (item as Material).name, unit: (item as Material).unit, qty };
    });
  };
  const nextNo = (c: Ctx, kind: string, pid: string) => byProject(c, kind, pid).reduce((m, x) => Math.max(m, x.no ?? 0), 0) + 1;
  const repeat = (c: Ctx, kind: string, pid: string, requestId: unknown) =>
    requestId ? byProject(c, kind, pid).find((x) => x.requestId === requestId) : undefined;

  r.post('/stores/:pid/indent', (c, req) => {
    allow(c.user, 'owner', 'manager', 'engineer', 'supervisor', 'storekeeper');
    const pid = String(req.params.pid);
    own(c, 'project', pid);
    const b = req.body;
    if (repeat(c, 'indent', pid, b.requestId)) return view(c, pid);
    const lines = linesFrom(c, pid, b.lines).map((l) => ({ ...l, approvedQty: 0, received: 0 }));
    const neededBy = date(b.neededBy, 'Needed by');
    if (neededBy < todayIST()) bad('"Needed by" cannot be in the past');
    const indent = db.put('indent', { org: c.user.org, projectId: pid, no: nextNo(c, 'indent', pid), lines, neededBy, note: String(b.note ?? '').slice(0, 200),
      status: 'submitted', raisedBy: c.user.id, raisedByName: c.user.name, requestId: String(b.requestId ?? ''), at: new Date().toISOString() });
    const s = setupOf(db, pid);
    if (s.managerId) sms(s.managerId, `Indent ${indent.no} from ${c.user.name}: ${lines.length} item(s), needed by ${neededBy}. Open Stores to approve.`);
    audit(db, c.user, 'indent.raised', indent.id, null, indent);
    return view(c, pid);
  });

  r.post('/stores/indent-decide', (c, req) => {
    allow(c.user, 'owner', 'manager');
    const i = own(c, 'indent', req.body.id);
    if (i.status !== 'submitted') bad('This indent is already decided', 409);
    if (i.raisedBy === c.user.id) bad('Another manager or the owner must approve your own indent', 403);
    const approve = req.body.approve === true;
    const lines = i.lines.map((l: any) => ({ ...l, approvedQty: !approve ? 0 : r2(num(req.body.qty?.[l.itemId] ?? l.qty, `Approved quantity of ${l.name}`, 0, l.qty)) }));
    const next = db.put('indent', { ...i, lines, status: approve ? 'approved' : 'rejected', decidedByName: c.user.name });
    sms(i.raisedBy, `Indent ${i.no} ${next.status} by ${c.user.name}.`);
    audit(db, c.user, `indent.${next.status}`, i.id, i, next);
    return view(c, i.projectId);
  });

  r.post('/stores/:pid/move', (c, req) => {
    const pid = String(req.params.pid);
    own(c, 'project', pid);
    const b = req.body;
    const type = (['opening', 'receipt', 'issue', 'return', 'adjust'].includes(b.type) ? b.type : bad('Choose the type of entry')) as MoveType;
    if (type === 'opening' || type === 'adjust') allow(c.user, 'owner', 'manager');
    else allow(c.user, 'owner', 'manager', 'engineer', 'supervisor', 'storekeeper');
    const s = setupOf(db, pid);
    if (![s.keeperId, s.managerId].every((u) => u && db.get('user', u)?.org === c.user.org)) bad('First choose the store in-charge and the manager under "People"');
    if (repeat(c, 'move', pid, b.requestId)) return view(c, pid);
    const lines = linesFrom(c, pid, b.lines, type === 'adjust');
    const t = todayIST(), d = date(b.date ?? t);
    if (d > t) bad('Date cannot be in the future');
    if (type !== 'opening' && d < addDays(t, -7)) bad('Entries older than 7 days are not accepted. Use a correction.');
    const ref = String(b.ref ?? '').trim().slice(0, 200);
    const issuedTo = String(b.issuedTo ?? '').trim().slice(0, 100);
    if (type === 'issue' && !issuedTo) bad('Say who is taking the material');
    if (type === 'adjust' && !ref) bad('Give the reason for the correction');
    const moves = byProject(c, 'move', pid) as unknown as (Move & Doc)[];
    for (const l of lines) {
      const out = type === 'issue' ? l.qty : type === 'adjust' && l.qty < 0 ? -l.qty : 0;
      const free = out ? available(moves, l.itemId, d) : 0;
      if (out > free) bad(`Only ${Math.max(0, free)} ${l.unit} of ${l.name} is available on ${d}`);
    }
    let indentId: string | null = null;
    if (type === 'receipt' && b.indentId) {
      const i = own(c, 'indent', b.indentId);
      if (i.projectId !== pid || i.status !== 'approved') bad('Choose an approved indent');
      for (const l of lines) {
        const il = i.lines.find((x: any) => x.itemId === l.itemId) ?? bad(`${l.name} is not in indent ${i.no}`);
        const waiting = moves.filter((m) => m.status === 'pending' && m.indentId === i.id).flatMap((m) => m.lines).filter((x) => x.itemId === l.itemId).reduce((a, x) => a + x.qty, 0);
        const left = r2((il as any).approvedQty - (il as any).received - waiting);
        if (l.qty > left) bad(`Only ${left} ${l.unit} of ${l.name} is left on indent ${i.no}`);
      }
      indentId = i.id;
    }
    const approvers = [s.keeperId, s.managerId];
    const codes = Object.fromEntries(approvers.map((u) => [u, String(crypto.randomInt(100000, 1000000))]));
    const move = db.put('move', { org: c.user.org, projectId: pid, no: nextNo(c, 'move', pid), type, date: d, lines, ref, issuedTo, indentId,
      status: 'pending', makerName: c.user.name, maker: c.user.id, approvers, confirmed: [], codes, tries: {}, requestId: String(b.requestId ?? ''), at: new Date().toISOString() });
    const summary = lines.slice(0, 3).map((l) => `${l.qty} ${l.unit} ${l.name}`).join(', ') + (lines.length > 3 ? ` and ${lines.length - 3} more` : '');
    for (const u of approvers) sms(u, `Stock ${type} no. ${move.no} by ${c.user.name} dated ${d}: ${summary}. Your code ${codes[u]}. Enter it in Stores > Confirm only if correct.`);
    audit(db, c.user, `stock.${type}.entered`, move.id, null, { no: move.no, lines, ref, issuedTo });
    return view(c, pid);
  });

  const pendingMove = (c: Ctx, id: unknown) => {
    allow(c.user, ...STAFF);
    const m = own(c, 'move', id);
    if (m.status !== 'pending') bad(`This entry is already ${m.status}`, 409);
    return m;
  };

  r.post('/stores/confirm', (c, req) => {
    const m = pendingMove(c, req.body.id);
    if (!m.approvers.includes(c.user.id)) bad('Only the store in-charge and the manager can confirm', 403);
    if (m.confirmed.includes(c.user.id)) bad('You have already confirmed', 409);
    if (String(req.body.code ?? '').trim() !== m.codes[c.user.id]) {
      const n = (m.tries[c.user.id] ?? 0) + 1;
      db.put('move', { ...m, tries: { ...m.tries, [c.user.id]: n }, status: n >= 5 ? 'cancelled' : 'pending' });
      audit(db, c.user, n >= 5 ? 'stock.cancelled.wrong-code' : 'stock.wrong-code', m.id);
      db.flush(); // the failed attempt must be remembered although this request fails
      bad(n >= 5 ? 'Wrong code 5 times: the entry is cancelled' : `Wrong code. ${5 - n} tries left.`);
    }
    const confirmed = [...m.confirmed, c.user.id];
    const done = confirmed.length === m.approvers.length;
    const next = db.put('move', { ...m, confirmed, status: done ? 'confirmed' : 'pending' });
    audit(db, c.user, done ? `stock.${m.type}.confirmed` : 'stock.first-confirmation', m.id, null, { no: m.no });
    if (done) {
      if (m.indentId) {
        const i = own(c, 'indent', m.indentId);
        const lines = i.lines.map((l: any) => ({ ...l, received: r2(l.received + (m.lines.find((x: any) => x.itemId === l.itemId)?.qty ?? 0)) }));
        db.put('indent', { ...i, lines, status: lines.every((l: any) => l.received >= l.approvedQty) ? 'closed' : 'approved' });
      }
      const all = byProject(c, 'move', m.projectId) as unknown as Move[];
      for (const u of m.approvers) sms(u, `Stock ${m.type} no. ${m.no} recorded. Balance: ${m.lines.map((l: any) => `${l.name} ${balance(all, l.itemId)} ${l.unit}`).join(', ')}.`);
    }
    return view(c, next.projectId);
  });

  r.post('/stores/reject', (c, req) => {
    const m = pendingMove(c, req.body.id);
    const approver = m.approvers.includes(c.user.id);
    if (!approver && m.maker !== c.user.id && c.user.role !== 'owner') bad('Your role cannot do this', 403);
    const status = approver && m.maker !== c.user.id ? 'rejected' : 'cancelled';
    db.put('move', { ...m, status, closedByName: c.user.name });
    for (const u of m.approvers) sms(u, `Stock ${m.type} no. ${m.no} ${status} by ${c.user.name}.`);
    audit(db, c.user, `stock.${status}`, m.id, null, { no: m.no });
    return view(c, m.projectId);
  });
}
