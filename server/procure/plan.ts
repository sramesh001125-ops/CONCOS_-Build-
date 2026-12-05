// Procurement intelligence for one project: material need, stock, quotations, vendor checks, delivery, workforce and cost,
// re-checked from the source records, with a person's approval before even a draft order. Rule-based; no AI model.
import type { Ctx } from '../core.ts';
import { own, allow, audit, bad, str } from '../core.ts';
import { byProject } from '../construction.ts';
import { storeForecast, todayIST } from '../stores.ts';
import { rows, createRecord } from '../registers.ts';
import { books } from '../accounts.ts';
import { levelBids, r2 } from '../../shared/rules.ts';
import { matchFor } from '../../shared/exchange.ts';
import { addDays } from '../../shared/stock.ts';

type Check = { name: string; result: 'pass' | 'fail' | 'unknown'; detail: string };
const WORDS: Record<string, RegExp> = { cement: /cement|concrete|mortar|plaster/i, steel: /steel|rebar|reinforcement|tmt/i, sand: /sand/i, aggregate: /aggregate|jelly|concrete/i, bricks: /brick|block|masonry/i, tiles: /tile/i, paint: /paint/i };

export function projectPlan(c: Ctx, pid: string) {
  allow(c.user, 'owner', 'manager', 'engineer');
  const project = own(c, 'project', pid), today = todayIST();
  const boq = byProject(c, 'boq', pid);
  const materials = storeForecast(c, pid).filter((m) => m.totalNeed !== null || m.order > 0 || m.level !== 'ok').map((m) => ({
    key: m.key, label: m.label, unit: m.unit, totalNeed: m.totalNeed, onHand: m.onHand, daysLeft: m.daysLeft, order: m.order, basis: m.basis, confidence: m.confidence, notes: m.notes,
    boqLines: boq.filter((b) => WORDS[m.key]?.test(`${b.section} ${b.item}`)).map((b) => ({ id: b.id, item: b.item, qty: b.qty, unit: b.unit })),
  }));
  const vendors = c.db.list('vendor', c.user.org), quotes = rows(c, 'quote', pid).filter((q) => q.status !== 'withdrawn'), orders = rows(c, 'po', pid);
  const verdictOf = (name: string): string => vendors.find((v) => v.name.toLowerCase() === name.toLowerCase())?.verdict ?? 'not assessed';
  const enquiries = [...new Set(quotes.map((q) => q.enquiry))].map((enquiry) => {
    const all = quotes.filter((q) => q.enquiry === enquiry), valid = all.filter((q) => q.validTill >= today);
    const level = levelBids(valid.map((q) => ({ vendor: q.vendor, amount: q.amount, leadDays: q.leadDays, exclusions: q.leftOut ? [{ item: q.leftOut, cost: q.leftOutCost === '' ? null : q.leftOutCost }] : [] })));
    const bids = level.rows.map((x) => ({ vendor: x.vendor, amount: x.amount, levelled: x.levelled, leadDays: x.leadDays, unpriced: x.unpriced, vendorCheck: verdictOf(x.vendor), source: `quote:${valid.find((q) => q.vendor === x.vendor)!.id}` }));
    const best = level.needsHuman ? undefined : bids.find((b) => b.vendorCheck === 'pass');
    const source = best && valid.find((q) => `quote:${q.id}` === best.source)!;
    const related = materials.filter((m) => WORDS[m.key]?.test(enquiry) && m.daysLeft !== null);
    const stockDays = related.length ? Math.min(...related.map((m) => m.daysLeft!)) : null;
    const open = orders.find((p) => p.enquiry === enquiry && p.status !== 'cancelled');
    // Checked again from the stored records, not from the figures computed above.
    const checks: Check[] = best && source ? [
      { name: 'At least two valid quotations', result: valid.length >= 2 ? 'pass' : 'fail', detail: `${valid.length} valid, ${all.length - valid.length} expired` },
      { name: 'Like-for-like price recomputed', result: r2(source.amount + (source.leftOut ? Number(source.leftOutCost) : 0)) === best.levelled ? 'pass' : 'fail', detail: `Rs ${source.amount} + left out Rs ${source.leftOut ? source.leftOutCost : 0}` },
      { name: 'Vendor passed pre-qualification', result: verdictOf(best.vendor) === 'pass' ? 'pass' : 'fail', detail: verdictOf(best.vendor) },
      { name: 'Delivery before stock runs out', result: stockDays === null ? 'unknown' : source.leadDays <= stockDays ? 'pass' : 'fail', detail: stockDays === null ? 'No stock forecast matches this enquiry' : `${source.leadDays} day lead time, stock for ${stockDays} day(s)` },
      { name: 'No order already raised', result: open ? 'fail' : 'pass', detail: open ? `Order is ${open.status}` : 'None' },
    ] : [];
    return {
      enquiry, bids, expired: all.length - valid.length, stockDays, checks, ordered: open?.status ?? null, recommended: best?.vendor ?? null,
      why: best ? `Lowest like-for-like price among vendors that passed pre-qualification` : level.needsHuman ? (valid.length < 2 ? 'Fewer than two valid quotations' : 'Something left out has no price') : 'No quoting vendor has passed pre-qualification',
      // A delivery risk is shown to the approver; it does not by itself stop a draft.
      canDraft: !!best && !open && checks.filter((x) => x.name !== 'Delivery before stock runs out').every((x) => x.result === 'pass'),
      deliveryRisk: checks.some((x) => x.name === 'Delivery before stock runs out' && x.result === 'fail'),
    };
  });
  const workers = c.db.list('user').filter((u) => u.profile?.searchable !== false && u.profile?.available).map((u) => ({ ...u.profile, id: u.id }));
  const bookings = c.db.list('booking');
  const workforce = c.db.list('job', c.user.org).filter((j) => j.projectId === pid && j.open).map((j) => ({
    title: j.title, skill: j.skill, required: j.positions, confirmed: bookings.filter((b) => b.jobId === j.id && ['confirmed', 'started'].includes(b.state)).length,
    matchingListed: matchFor(j as any, workers).length,
  }));
  const proposed = r2(enquiries.filter((e) => e.canDraft).reduce((s, e) => s + e.bids.find((b) => b.vendor === e.recommended)!.amount, 0));
  const p = ['owner', 'manager'].includes(c.user.role) ? books(c, pid).position[0] : null;
  const cost = p ? { budget: p.budget, actual: p.actual, committed: p.committed, proposed, withinBudget: p.budget === null ? null : r2(p.actual + p.committed + proposed) <= p.budget } : null;
  const missing = [
    !boq.length && 'No BOQ lines entered', !materials.length && 'No material forecast: set the building area in Stores', !quotes.length && 'No quotations entered for this project',
    !workforce.length && 'No labour requirement posted for this project', p && p.budget === null && 'No cost budget approved',
  ].filter(Boolean) as string[];
  return { project: { id: pid, name: project.name }, asOf: today, boqLines: boq.length, materials, enquiries, lateOrders: orders.filter((o) => o.status === 'issued' && o.due < today).map((o) => ({ enquiry: o.enquiry, vendor: o.vendor, due: o.due })), workforce, cost, missing,
    method: 'Rules over your own records. Material need uses planning norms by building area, not a quantity take-off from drawings.' };
}

export function draftOrder(c: Ctx, body: any) {
  allow(c.user, 'owner', 'manager');
  const pid = str(body.projectId, 'Project'), enquiry = str(body.enquiry, 'Enquiry', 120);
  const plan = projectPlan(c, pid);
  const e = plan.enquiries.find((x) => x.enquiry === enquiry) ?? bad('Unknown enquiry', 404);
  if (!e.canDraft) bad('This recommendation does not pass its checks', 409);
  const bid = e.bids.find((b) => b.vendor === e.recommended)!;
  if (body.vendor !== bid.vendor) bad('The recommendation changed. Read the plan again.', 409);
  const po = createRecord(c, 'po', pid, { enquiry, vendor: bid.vendor, amount: bid.amount, due: addDays(plan.asOf, bid.leadDays ?? 0) });
  audit(c.db, c.user, 'procurement.draft-approved', po.id, null, { enquiry, vendor: bid.vendor, deliveryRisk: e.deliveryRisk });
  return projectPlan(c, pid);
}
