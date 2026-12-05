// The numbers on the management dashboard, all worked out from the records the caller may see.
import type { Router } from 'express';
import type { Db } from './db.ts';
import { route, allow, STAFF, type Ctx } from './core.ts';
import { rows } from './registers.ts';
import { wagesSummary } from './construction.ts';
import { journal, positionOf } from './accounts.ts';
import { storeForecast, todayIST } from './stores.ts';
import { proposals } from './agent/orchestrator.ts';
import { READERS, REGISTER } from '../shared/registers.ts';
import { addDays } from '../shared/stock.ts';
import { boqTotal, r2 } from '../shared/rules.ts';

export interface Attention { level: 'risk' | 'watch'; title: string; sub: string; to: string }

export function dashboard(c: Ctx) {
  const t = todayIST(), org = c.user.org;
  const money = ['owner', 'manager', 'accountant', 'auditor'].includes(c.user.role);
  const reads = (key: string) => (READERS(REGISTER[key]) as readonly string[]).includes(c.user.role);
  const projects = c.db.list('project', org);
  const attention: Attention[] = [];
  const add = (level: Attention['level'], title: string, sub: string, to: string) => attention.push({ level, title, sub, to });
  let stockAlerts = 0;

  const portfolio = projects.map((p) => {
    const tasks = rows(c, 'task', p.id);
    const late = tasks.filter((x) => x.status !== 'done' && x.end < t);
    late.forEach((x) => add('risk', `Overdue: ${x.name}`, `${p.name} · due ${x.end}`, 'schedule'));
    for (const f of storeForecast(c, p.id).filter((f) => f.level !== 'ok')) {
      stockAlerts++;
      add(f.level === 'alert' ? 'risk' : 'watch', `${f.label} ${f.daysLeft === null ? 'is low' : `lasts about ${f.daysLeft} day(s)`}`, p.name, 'stores');
    }
    rows(c, 'po', p.id).filter((x) => x.status === 'issued' && x.due < t).forEach((x) => add('risk', `Delivery overdue: ${x.enquiry}`, `${x.vendor} · due ${x.due}`, 'orders'));
    const billed = c.db.list('bill', org).filter((b) => b.projectId === p.id).reduce((m, b) => Math.max(m, b.workToDate), 0);
    const boq = boqTotal(c.db.list('boq', org).filter((b) => b.projectId === p.id) as any);
    if (money && boq > p.value) add('risk', 'Estimate is above contract value', `${p.name} · BOQ Rs ${boq.toLocaleString('en-IN')}`, 'boq');
    return { id: p.id, name: p.name, site: p.site, end: p.end, active: p.end >= t,
      progress: tasks.length ? r2(tasks.reduce((s, x) => s + Number(x.progress), 0) / tasks.length) : null,
      state: late.length ? 'Behind' : tasks.length ? 'No overdue activity' : 'No schedule yet',
      value: money ? p.value : null, boq: money ? boq : null, billedPct: money && p.value ? r2((billed / p.value) * 100) : null };
  });

  const safety = rows(c, 'safety').filter((x) => x.status === 'open' && ['Incident', 'Near miss'].includes(x.type));
  safety.forEach((x) => add(x.severity === 'High' ? 'risk' : 'watch', `${x.type} still open`, x.detail, 'safety'));
  rows(c, 'compliance').filter((x) => x.status === 'valid' && x.validTill <= addDays(t, 30))
    .forEach((x) => add(x.validTill < t ? 'risk' : 'watch', `${x.item} ${x.validTill < t ? 'has expired' : 'expires soon'}`, x.validTill, 'compliance'));

  const cash = money ? rows(c, 'cash').filter((x) => x.status === 'expected') : [];
  const wagesDue = money ? r2(wagesSummary(c).reduce((s, w) => s + Math.max(0, w.due), 0)) : 0;
  const sum = (direction: string) => r2(cash.filter((x) => x.direction === direction).reduce((s, x) => s + x.amount, 0));
  const workers = c.db.list('worker', org);
  const present = c.db.list('attendance', org).filter((a) => a.date === t && a.status !== 'absent').length;
  const posted = money ? journal(c) : [];
  const positions = money ? projects.map((p) => positionOf(c, p, posted)) : [];
  const approvals = {
    agent: proposals(c).filter((p) => p.canDecide).length,
    attendance: ['owner', 'manager'].includes(c.user.role) ? c.db.list('attendance', org).filter((a) => !a.approved).length : 0,
    indents: ['owner', 'manager'].includes(c.user.role) ? c.db.list('indent', org).filter((i) => i.status === 'submitted' && i.raisedBy !== c.user.id).length : 0,
  };
  // Spending that has actually been recorded; nothing is estimated.
  const spent = money ? r2(c.db.list('payment', org).filter((p) => p.status !== 'failed').reduce((s, p) => s + p.amount, 0) + rows(c, 'cash').filter((x) => x.status === 'settled' && x.direction === 'Payment').reduce((s, x) => s + x.amount, 0)) : null;
  const materials = projects[0] ? storeForecast(c, projects[0].id).filter((f) => f.onHand > 0 || f.level !== 'ok').slice(0, 4).map((f) => ({ label: f.label, onHand: f.onHand, unit: f.unit, level: f.level })) : [];

  return {
    today: t, money, portfolio, materials, spent,
    kpi: {
      activeProjects: portfolio.filter((p) => p.active).length,
      openTenders: reads('tender') ? rows(c, 'tender').filter((x) => ['draft', 'submitted'].includes(x.status)).length : null,
      receivables: money ? sum('Receipt') : null,
      payables: money ? r2(sum('Payment') + wagesDue) : null,
      stockAlerts, workers: workers.length, present,
      // Contract value and cost budget are different things, and a BOQ total is neither.
      contractValue: money ? r2(projects.reduce((s, p) => s + p.value, 0)) : null,
      budgetVariance: money && positions.some((p) => p.budgetVariance !== null) ? r2(positions.reduce((s, p) => s + (p.budgetVariance ?? 0), 0)) : null,
      withoutBudget: money ? positions.filter((p) => p.budget === null).length : null,
      safetyOpen: safety.length,
      approvals: approvals.agent + approvals.attendance + approvals.indents,
    },
    approvals,
    attention: attention.sort((a, b) => (a.level === b.level ? 0 : a.level === 'risk' ? -1 : 1)),
  };
}

export function dashboardRoutes(db: Db, router: Router) {
  const r = route(db, router);
  r.get('/dashboard', (c) => { allow(c.user, ...STAFF); return dashboard(c); });
}
