// Outside parties: suppliers, clients and consultants. Each has a private space of their own and sees a company's
// records only through the narrow views below, so no company screen or route is open to them.
import type { Router } from 'express';
import type { Db, Doc } from './db.ts';
import { route, own, allow, audit, bad, str, num, date, type Ctx } from './core.ts';
import { notify } from './notices.ts';

const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const text = (v: unknown, n = 200) => String(v ?? '').trim().slice(0, n);

export function portalRoutes(db: Db, router: Router) {
  const r = route(db, router);
  const orgName = (org: string) => db.get('org', org)?.name ?? 'A company';
  const BUYERS = ['owner', 'manager', 'engineer', 'storekeeper'] as const;

  // ---- supplier ----
  r.get('/supplier/profile', (c) => { allow(c.user, 'supplier'); return c.user.supplier ?? null; });
  r.post('/supplier/profile', (c, req) => {
    allow(c.user, 'supplier');
    const b = req.body, business = str(b.business, 'Business name', 100);
    if (db.list('user').some((u) => u.id !== c.user.id && u.supplier?.business.toLowerCase() === business.toLowerCase())) bad('Another supplier already uses this business name', 409);
    const items = (Array.isArray(b.items) ? b.items : c.user.supplier?.items ?? []).slice(0, 100);
    const supplier = { business, categories: str(b.categories, 'What you supply', 200), area: str(b.area, 'Area served', 100), listed: b.listed !== false, items };
    return db.put('user', { ...c.user, supplier }).supplier;
  });
  r.post('/supplier/item', (c, req) => {
    allow(c.user, 'supplier');
    const s = c.user.supplier ?? bad('Save your business details first', 409) as any;
    const b = req.body;
    const items = b.remove !== undefined ? s.items.filter((_: unknown, i: number) => i !== Number(b.remove))
      : [...s.items, { name: str(b.name, 'Item', 120), unit: str(b.unit, 'Unit', 20), rate: num(b.rate, 'Rate', 0, 1e9), kind: b.kind === 'rental' ? 'rental' : 'sale' }].slice(0, 100);
    return db.put('user', { ...c.user, supplier: { ...s, items } }).supplier;
  });
  r.get('/suppliers', (c) => {
    allow(c.user, ...BUYERS);
    return db.list('user').filter((u) => u.role === 'supplier' && u.supplier?.listed).map((u) => ({ id: u.id, business: u.supplier.business, categories: u.supplier.categories, area: u.supplier.area, items: u.supplier.items }));
  });
  const sent = (c: Ctx) => db.list('enquiry', c.user.org).sort((a, b) => b.at.localeCompare(a.at)).map((e) => ({ id: e.id, supplier: e.business, title: e.title, due: e.due, quoted: db.list('r_quote', c.user.org).some((q) => q.enquiryId === e.id && q.status !== 'withdrawn') }));
  r.get('/supplier/sent', (c) => { allow(c.user, ...BUYERS); return sent(c); });
  r.post('/supplier/enquiry', (c, req) => {
    allow(c.user, ...BUYERS);
    const b = req.body, s = db.get('user', str(b.supplierId, 'Supplier'));
    if (s?.role !== 'supplier' || !s.supplier?.listed) bad('Supplier not found', 404);
    own(c, 'project', str(b.projectId, 'Project'));
    const title = str(b.title, 'Enquiry name', 120);
    if (db.list('enquiry', c.user.org).some((e) => e.supplierId === s!.id && e.title === title && e.projectId === b.projectId)) bad('This enquiry was already sent to this supplier', 409);
    const due = date(b.due, 'Reply by');
    db.put('enquiry', { org: c.user.org, projectId: b.projectId, supplierId: s!.id, business: s!.supplier.business, title, details: str(b.details, 'Details', 1000), due, at: new Date().toISOString() });
    audit(db, c.user, 'enquiry.sent', s!.id, null, { title });
    notify(db, s!.id, `New enquiry from ${orgName(c.user.org)}: ${title}`, 'supplierdesk');
    return sent(c);
  });
  const inbox = (c: Ctx) => db.list('enquiry').filter((e) => e.supplierId === c.user.id).sort((a, b) => b.at.localeCompare(a.at)).map((e) => {
    const quote = db.list('r_quote', e.org).find((q) => q.enquiryId === e.id && q.status !== 'withdrawn');
    const orders = db.list('r_po', e.org).filter((p) => p.projectId === e.projectId && p.enquiry === e.title && p.vendor.toLowerCase() === e.business.toLowerCase() && ['issued', 'delivered'].includes(p.status))
      .map((p) => ({ id: p.id, amount: p.amount, due: p.due, status: p.status, supplierNote: p.supplierNote ?? '' }));
    return { id: e.id, company: orgName(e.org), title: e.title, details: e.details, due: e.due, quote: quote ? { amount: quote.amount, leadDays: quote.leadDays, validTill: quote.validTill, leftOut: quote.leftOut } : null, orders };
  });
  r.get('/supplier/inbox', (c) => { allow(c.user, 'supplier'); return inbox(c); });
  r.post('/supplier/quote', (c, req) => {
    allow(c.user, 'supplier');
    const b = req.body, e = db.get('enquiry', str(b.enquiryId, 'Enquiry'));
    if (!e || e.supplierId !== c.user.id) bad('Enquiry not found', 404);
    if (e!.due < today()) bad('The reply date has passed', 409);
    if (db.list('r_po', e!.org).some((p) => p.projectId === e!.projectId && p.enquiry === e!.title && p.status !== 'cancelled')) bad('An order already exists for this enquiry', 409);
    const validTill = date(b.validTill, 'Valid till'), leftOut = text(b.leftOut);
    db.list('r_quote', e!.org).filter((q) => q.enquiryId === e!.id && q.status === 'received').forEach((q) => db.put('r_quote', { ...q, status: 'withdrawn' }));
    const q = db.put('r_quote', { org: e!.org, projectId: e!.projectId, enquiryId: e!.id, supplierId: c.user.id, enquiry: e!.title, vendor: e!.business, amount: num(b.amount, 'Amount', 1, 1e10), leftOut,
      leftOutCost: leftOut && b.leftOutCost !== undefined && b.leftOutCost !== '' ? num(b.leftOutCost, 'Cost of what is left out', 0, 1e10) : '', leadDays: num(b.leadDays, 'Delivery in days', 0, 365), validTill,
      status: 'received', maker: c.user.id, makerName: `${e!.business} (supplier)`, at: new Date().toISOString() });
    audit(db, { ...c.user, org: e!.org }, 'quote.from-supplier', q.id, null, { enquiry: e!.title });
    db.list('user').filter((u) => u.org === e!.org && ['owner', 'manager'].includes(u.role)).forEach((u) => notify(db, u.id, `${e!.business} sent a quotation for ${e!.title}.`, 'procureplan'));
    return inbox(c);
  });
  r.post('/supplier/dispatch', (c, req) => {
    allow(c.user, 'supplier');
    const mine = inbox(c).flatMap((e) => e.orders).find((o) => o.id === req.body.poId) ?? bad('Order not found', 404);
    const po = db.get('r_po', mine.id) as Doc;
    db.put('r_po', { ...po, supplierNote: str(req.body.note, 'Note', 300) });
    return inbox(c);
  });

  // ---- client and consultant ----
  const grants = (c: Ctx) => db.list('grant', c.user.org).map((g) => ({ id: g.id, projectId: g.projectId, project: db.get('project', g.projectId)?.name, name: db.get('user', g.userId)?.name, kind: g.kind,
    remarks: db.list('remark', c.user.org).filter((m) => m.grantId === g.id).map((m) => ({ text: m.text, at: m.at })) }));
  r.get('/portal/grants', (c) => { allow(c.user, 'owner', 'manager'); return grants(c); });
  r.post('/portal/grant', (c, req) => {
    allow(c.user, 'owner');
    const b = req.body, p = own(c, 'project', str(b.projectId, 'Project'));
    const u = db.list('user').find((x) => x.phone === String(b.phone).replace(/\D/g, '').slice(-10));
    if (!u || !['client', 'consultant'].includes(u.role)) bad('No client or consultant account has this mobile number. Ask them to register first.', 404);
    db.put('grant', { id: `${p.id}_${u!.id}`, org: c.user.org, projectId: p.id, userId: u!.id, kind: u!.role });
    audit(db, c.user, 'portal.granted', u!.id, null, { project: p.name, kind: u!.role });
    notify(db, u!.id, `${orgName(c.user.org)} gave you access to ${p.name}.`, 'portal');
    return grants(c);
  });
  r.post('/portal/revoke', (c, req) => {
    allow(c.user, 'owner');
    const g = own(c, 'grant', req.body.id);
    db.del('grant', g.id); audit(db, c.user, 'portal.revoked', g.userId, { projectId: g.projectId }, null);
    return grants(c);
  });
  const mine = (c: Ctx) => db.list('grant').filter((g) => g.userId === c.user.id).map((g) => {
    const p = db.get('project', g.projectId)!, of = (kind: string) => db.list(kind, g.org).filter((x) => x.projectId === p.id);
    const base = { grantId: g.id, kind: g.kind, company: orgName(g.org), project: p.name, site: p.site, start: p.start, end: p.end,
      tasks: of('r_task').map((t) => ({ name: t.name, start: t.start, end: t.end, progress: t.progress })),
      remarks: db.list('remark', g.org).filter((m) => m.grantId === g.id).map((m) => ({ text: m.text, at: m.at })) };
    // A client sees progress and what was certified. A consultant sees drawings and queries. Neither sees costs, wages or vendors.
    if (g.kind === 'client') return { ...base,
      reports: of('dpr').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7).map((d) => ({ date: d.date, note: d.note })),
      photos: of('photo').filter((x) => x.shared).slice(-12).map((x) => ({ date: x.date, caption: x.caption, data: x.data })),
      bills: of('bill').filter((x) => x.status === 'certified').map((x) => ({ number: x.number, workToDate: x.workToDate, net: x.net })),
      changes: of('r_change').filter((x) => x.status === 'approved').map((x) => ({ title: x.title, amount: x.amount, days: x.days })) };
    return { ...base,
      drawings: of('r_drawing').map((d) => ({ number: d.number, name: d.name, revision: d.revision, discipline: d.discipline, status: d.status })),
      rfis: of('r_rfi').map((x) => ({ id: x.id, subject: x.subject, detail: x.detail, due: x.due, status: x.status, answer: x.answer ?? '', suggested: x.consultantAnswer ?? '' })) };
  });
  r.get('/portal/mine', (c) => { allow(c.user, 'client', 'consultant'); return mine(c); });
  const grantOf = (c: Ctx, id: unknown) => { const g = db.get('grant', String(id)); return g && g.userId === c.user.id ? g : bad('Not found', 404); };
  r.post('/portal/remark', (c, req) => {
    allow(c.user, 'client', 'consultant');
    const g = grantOf(c, req.body.grantId) as Doc, note = str(req.body.text, 'Remark', 600);
    db.put('remark', { org: g.org, grantId: g.id, text: note, at: new Date().toISOString() });
    db.list('user').filter((u) => u.org === g.org && u.role === 'owner').forEach((u) => notify(db, u.id, `${c.user.name}: ${note.slice(0, 80)}`, 'access'));
    return mine(c);
  });
  // A consultant's reply is a suggestion on the record. The company still answers and closes the query.
  r.post('/portal/rfi', (c, req) => {
    allow(c.user, 'consultant');
    const g = grantOf(c, req.body.grantId) as Doc, x = db.get('r_rfi', String(req.body.rfiId));
    if (!x || x.org !== g.org || x.projectId !== g.projectId) bad('Query not found', 404);
    db.put('r_rfi', { ...x!, consultantAnswer: `${str(req.body.answer, 'Reply', 1000)} (${c.user.name}, ${today()})` });
    audit(db, { ...c.user, org: g.org }, 'rfi.consultant-reply', x!.id, null, {});
    return mine(c);
  });
}
