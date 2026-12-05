// Agents are deterministic checks. They read, report and suggest. They never write business records.
import type { Router } from 'express';
import type { Db } from './db.ts';
import { route, own, allow, STAFF, type Ctx } from './core.ts';
import { wagesSummary } from './construction.ts';
import { storeForecast, todayIST } from './stores.ts';
import { wageFor, boqTotal, checkEntry, raBill } from '../shared/rules.ts';

export interface Finding { agent: number; severity: 'ok' | 'warn' | 'alert'; finding: string; sources: string[]; confidence: number; action: string; needsHuman: boolean }
const f = (agent: number, severity: Finding['severity'], finding: string, sources: string[] = [], action = 'No action needed', confidence = 1): Finding =>
  ({ agent, severity, finding, sources, confidence, action, needsHuman: severity !== 'ok' });

export function runAgents(c: Ctx, projectId: string): Finding[] {
  const { db, user } = c;
  const mine = (kind: string) => db.list(kind, user.org);
  const out: Finding[] = [];
  const project = own(c, 'project', projectId);
  const boq = mine('boq').filter((x) => x.projectId === projectId);
  // 2 BOQ checker
  if (!boq.length) out.push(f(2, 'warn', 'No BOQ items yet', [], 'Add or import BOQ items'));
  const seen = new Map<string, string>();
  boq.forEach((i) => {
    const k = `${i.section}|${i.item}`.toLowerCase();
    if (seen.has(k)) out.push(f(2, 'warn', `Possible duplicate item: ${i.item}`, [`boq:${seen.get(k)}`, `boq:${i.id}`], 'Check and remove one', 0.8));
    seen.set(k, i.id);
    if (i.qty === 0 || i.rate === 0) out.push(f(2, 'warn', `Zero quantity or rate: ${i.item}`, [`boq:${i.id}`], 'Fill the missing figure'));
  });
  const total = boqTotal(boq as any);
  if (total > project.value) out.push(f(2, 'alert', `BOQ Rs ${total} is above contract value Rs ${project.value}`, [`project:${projectId}`], 'Review estimate or contract'));
  // 7 Attendance checker
  const att = mine('attendance');
  const days = new Map<string, any[]>();
  att.forEach((a) => { const k = `${a.workerId}|${a.date}`; days.set(k, [...(days.get(k) ?? []), a]); });
  days.forEach((list) => {
    const units = list.reduce((s, a) => s + (a.status === 'present' ? 1 : a.status === 'half' ? 0.5 : 0), 0);
    if (units > 1 && list.some((a) => a.projectId === projectId)) out.push(f(7, 'alert', `Worker marked for more than one full day on ${list[0].date}`, list.map((a) => `attendance:${a.id}`), 'Confirm with supervisors'));
  });
  const projAtt = att.filter((a) => a.projectId === projectId);
  projAtt.filter((a) => a.ot > 4).forEach((a) => out.push(f(7, 'warn', `Overtime of ${a.ot} hours on ${a.date}`, [`attendance:${a.id}`], 'Check consent and safety', 0.9)));
  // 8 Wage checker
  const pending = projAtt.filter((a) => !a.approved);
  if (pending.length) out.push(f(8, 'warn', `${pending.length} attendance records await approval`, pending.slice(0, 5).map((a) => `attendance:${a.id}`), 'Owner or manager to approve'));
  // 14 Delivery and stock: from the confirmed stock register.
  storeForecast(c, projectId).filter((x) => x.level !== 'ok').forEach((x) =>
    out.push(f(14, x.level as 'warn' | 'alert', `${x.label}: ${x.notes.join(' ')}`, [`stores:${projectId}:${x.key}`], x.order ? `Raise an indent for about ${x.order} ${x.unit}` : 'Check the stock register', x.confidence)));
  const waiting = mine('move').filter((m) => m.projectId === projectId && m.status === 'pending');
  if (waiting.length) out.push(f(14, 'warn', `${waiting.length} stock entries await both confirmations`, waiting.slice(0, 5).map((m) => `move:${m.id}`), 'Store in-charge and manager to confirm'));
  // 11 Procurement planner
  mine('indent').filter((i) => i.projectId === projectId && i.status !== 'rejected' && i.status !== 'closed' && i.neededBy < todayIST()).forEach((i) =>
    out.push(f(11, 'warn', `Indent ${i.no} is past its needed-by date ${i.neededBy}`, [`indent:${i.id}`], 'Follow up with the supplier or approver')));
  // 22 Independent auditor: recompute from records.
  let errors = 0;
  projAtt.forEach((a) => { if (wageFor(a.rate, a.status, a.late, a.ot) !== a.wage) { errors++; out.push(f(22, 'alert', 'Stored wage does not match recomputation', [`attendance:${a.id}`], 'Investigate')); } });
  wagesSummary(c).filter((w) => w.due < 0).forEach((w) => { errors++; out.push(f(22, 'alert', `${w.name} has been paid more than approved wages`, [`worker:${w.workerId}`], 'Reconcile payments')); });
  mine('entry').filter((e) => !checkEntry(e.lines).ok).forEach((e) => { errors++; out.push(f(22, 'alert', 'Unbalanced ledger entry', [`entry:${e.id}`], 'Investigate')); });
  mine('bill').filter((b) => b.projectId === projectId).forEach((b) => { if (raBill(b.workToDate, b.previous, (b.retention / b.current) * 100, b.advanceRecovery).net !== b.net) { errors++; out.push(f(22, 'alert', `Bill ${b.number} arithmetic mismatch`, [`bill:${b.id}`], 'Investigate')); } });
  if (!errors) out.push(f(22, 'ok', `Rechecked ${projAtt.length} attendance records, payments, ledger and bills: no mismatch`, [`project:${projectId}`]));
  // 1 Managing agent summarises.
  const open = out.filter((x) => x.severity !== 'ok').length;
  return [f(1, open ? 'warn' : 'ok', open ? `${open} items need a person to look` : 'No open items', [], open ? 'Review the findings below' : 'No action needed'), ...out];
}

export function agentRoutes(db: Db, router: Router) {
  route(db, router).post('/agents/run', (c, req) => {
    allow(c.user, ...STAFF);
    return runAgents(c, String(req.body.projectId));
  });
}
