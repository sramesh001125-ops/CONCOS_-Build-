import { useState } from 'react';
import { api, useData, useAct, useApp, Form, Add, Table, today } from './ui.tsx';
import { ProjectPicker } from './construction.tsx';
import { REGISTERS, type Register } from '../shared/registers.ts';

function List({ def, pid }: { def: Register; pid: string }) {
  const { user, t } = useApp(); const act = useAct(); const [list, reload] = useData<any[]>(`/reg/${def.key}/${pid}`);
  const post = (path: string, body: object) => act(async () => { await api(path, body); reload(); });
  const money = (v: any) => (typeof v === 'number' ? v.toLocaleString('en-IN') : v);
  const [q, setQ] = useState(''); const [status, setStatus] = useState('');
  const statuses = [...new Set((list ?? []).map((x) => x.status as string))];
  const shown = (list ?? []).filter((x) => (!status || x.status === status) && (!q.trim() || def.fields.map((f) => x[f.k]).join(' ').toLowerCase().includes(q.trim().toLowerCase())));
  return <>
    {def.write.includes(user.role) && <Add title={def.add}><Form fields={def.fields.map((f) => ({ k: f.k, label: f.label, type: f.type, options: f.options, optional: f.optional, value: f.type === 'date' ? today() : undefined }))}
      onSubmit={(v) => act(async () => { await api(`/reg/${def.key}/${pid}`, v); reload(); })} /></Add>}
    {list && !list.length && <div className="empty">Nothing here yet.{def.write.includes(user.role) ? ` Use “${def.add}” to start.` : ''}</div>}
    {def.key === 'task' && !!list?.length && <Gantt tasks={list} />}
    {(list?.length ?? 0) > 3 && <div className="filter"><input type="search" aria-label="Search records" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
      <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{statuses.map((x) => <option key={x}>{x}</option>)}</select></div>}
    {!!list?.length && !shown.length && <div className="empty">No match.</div>}
    {shown.map((x) => <div className="card" key={x.id}>
      <div><b>{x[def.fields[0].k]}</b> <span className="tag">{x.status}</span></div>
      {def.fields.slice(1).filter((f) => x[f.k] !== '' && x[f.k] !== undefined).map((f) => <div className="pair" key={f.k}><span>{t(f.label)}</span><span>{money(x[f.k])}</span></div>)}
      <small>Added by {x.makerName}</small>
      {x.next.length > 0 && <div className="row">{x.next.map((s: any) => <button key={s.to} className="alt" onClick={() => post('/reg-step', { key: def.key, id: x.id, to: s.to })}>{s.label}</button>)}</div>}
      {x.canEdit && def.fields.some((f) => f.editable) && <details><summary>Update</summary>
        {def.fields.filter((f) => f.editable).map((f) => <Form key={f.k} button="Update" fields={[{ k: 'value', label: f.label, type: f.type, value: x[f.k] === '' ? undefined : x[f.k] }]} onSubmit={(v) => post('/reg-edit', { key: def.key, id: x.id, field: f.k, value: v.value })} />)}</details>}
    </div>)}
  </>;
}

function Gantt({ tasks }: { tasks: any[] }) {
  const list = [...tasks].sort((a, b) => a.start.localeCompare(b.start));
  const from = Date.parse(list[0].start), to = Math.max(...list.map((x) => Date.parse(x.end))) + 864e5, now = today();
  const at = (ms: number) => Math.max(0, Math.min(100, ((ms - from) / (to - from)) * 100));
  return <div className="card gantt"><b>Timeline</b> <small className="hint">{list[0].start} to {new Date(to - 864e5).toISOString().slice(0, 10)} · line marks today</small>
    {list.map((x) => <div className="line" key={x.id}><span>{x.name}</span>
      <div className="track" title={`${x.start} to ${x.end}, ${x.progress}%`}><div className={`span ${x.status !== 'done' && x.end < now ? 'late' : ''}`} style={{ left: `${at(Date.parse(x.start))}%`, width: `${Math.max(2, at(Date.parse(x.end) + 864e5) - at(Date.parse(x.start)))}%` }}><i style={{ width: `${x.progress}%` }} /></div>
        {Date.parse(now) >= from && Date.parse(now) <= to && <div className="now" style={{ left: `${at(Date.parse(now))}%` }} />}</div></div>)}
  </div>;
}

export function RegisterScreen({ keyName }: { keyName: string }) {
  const def = REGISTERS.find((r) => r.key === keyName)!;
  return def.project ? <ProjectPicker>{(pid) => <List def={def} pid={pid} />}</ProjectPicker> : <List def={def} pid="-" />;
}

const Pairs = ({ title, data }: { title: string; data: Record<string, any> }) =>
  <div className="card"><b>{title}</b>{Object.entries(data).map(([k, v]) => <div className="pair" key={k}><span>{k}</span><span>{typeof v === 'number' ? v.toLocaleString('en-IN') : v}</span></div>)}</div>;

function ReportFor({ pid }: { pid: string }) {
  const { user } = useApp(); const act = useAct(); const [r] = useData<any>(`/report/${pid}`);
  const taxOk = ['owner', 'accountant', 'auditor'].includes(user.role);
  const [tax] = useData<any[]>(taxOk ? `/tax-export/${pid}` : null);
  if (!r) return <p data-loading>Loading…</p>;
  const csv = () => act(async () => {
    const rows = tax ?? [];
    if (!rows.length) throw new Error('Add expected receipts or payments first');
    const cols = Object.keys(rows[0]);
    // A leading = + - @ would be run as a formula by a spreadsheet.
    const cell = (v: any) => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
    const url = URL.createObjectURL(new Blob([[cols, ...rows.map((x) => cols.map((c) => x[c]))].map((l) => l.map(cell).join(',')).join('\n')], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = 'tax-export.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  }, 'File made');
  return <>
    <Pairs title={`${r.project.name}: site position`} data={r.site} />
    {r.money && <><Pairs title="Budget (Rs)" data={{ 'Contract value': r.money.contract, 'Approved changes': r.money.approvedChanges, 'Revised contract': r.money.revisedContract, 'BOQ estimate': r.money.boq, 'Billed to date': r.money.billed, 'Wages due': r.money.wagesDue }} />
      <h3>Cash flow ahead</h3><Table head={['Days', 'Receipts', 'Payments and wages', 'Net']} rows={r.money.windows.map((w: any) => [w.days, w.inflow, w.outflow, <b className={w.net < 0 ? 'alert' : 'ok'}>{w.net}</b>])} /></>}
    <div className="card"><b>Client view</b> <small>(no costs or wages)</small>
      <div>{r.project.client}: progress {r.client.progress === null ? 'not recorded' : `${r.client.progress}%`}</div>
      {r.client.handover.map((h: any, i: number) => <div className="pair" key={i}><span>{h.item}</span><span>{h.status}</span></div>)}
      {r.client.lastReports.map((d: any, i: number) => <div key={i}><small>{d.date}</small> {d.note}</div>)}</div>
    {r.lender && <><Pairs title="Lender view" data={r.lender} /><p><small>Facts from your records only. Not a credit rating.</small></p></>}
    {taxOk && <><button className="alt" onClick={csv}>Tax export (CSV)</button><p><small>Uses the GST and TDS percentages you entered. Check them with your accountant.</small></p></>}
  </>;
}
export const Reports = () => <ProjectPicker>{(pid) => <ReportFor pid={pid} />}</ProjectPicker>;
