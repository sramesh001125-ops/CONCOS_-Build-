import { useEffect, useState } from 'react';
import { Photos } from './photos.tsx';
import { Mic } from 'lucide-react';
import { api, useData, useAct, useApp, Form, Table, Add, today, store, listen } from './ui.tsx';
import { SKILLS, TEMPLATES } from '../shared/catalog.ts';

// The project last chosen, shared with the agent panel on the same screen.
export let lastProject = '';
export function ProjectPicker({ children }: { children: (pid: string, project: any) => React.ReactNode }) {
  const [projects] = useData<any[]>('/projects'); const [pid, setPid] = useState('');
  if (!projects) return <p data-loading>Loading…</p>;
  if (!projects.length) return <p>Create a project first.</p>;
  const p = projects.find((x) => x.id === (pid || lastProject)) ?? projects[0];
  lastProject = p.id;
  return <><div className="row"><label>Project<select value={p.id} onChange={(e) => { lastProject = e.target.value; setPid(e.target.value); }}>{projects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label></div><div key={p.id}>{children(p.id, p)}</div></>;
}

export function Projects() {
  const [list, reload] = useData<any[]>('/projects'); const act = useAct();
  return <>
    <Table head={['Name', 'Client', 'Site', 'Template', 'Value (Rs)']} rows={(list ?? []).map((p) => [p.name, p.client, p.site, p.template, p.value])} />
    <Add title="New project"><Form fields={[{ k: 'name', label: 'Project name' }, { k: 'client', label: 'Client' }, { k: 'site', label: 'Site' }, { k: 'start', label: 'Start date', type: 'date' }, { k: 'end', label: 'End date', type: 'date' }, { k: 'value', label: 'Contract value (Rs)', type: 'number' }, { k: 'template', label: 'Industry template', options: TEMPLATES.map((x) => x.name) }]}
      onSubmit={(v) => act(async () => { await api('/projects', v); reload(); })} /></Add>
  </>;
}

function BoqFor({ pid, project }: { pid: string; project: any }) {
  const [boq, reload] = useData(`/boq/${pid}`); const act = useAct(); const { say } = useApp();
  const download = () => act(async () => { const { csv } = await api(`/boq/${pid}/export`); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = 'boq.csv'; a.click(); }, 'Exported');
  return <>
    <p><b>Total Rs {boq?.total ?? 0}</b> against contract Rs {project.value}</p>
    <Table head={['Section', 'Item', 'Unit', 'Qty', 'Rate']} rows={(boq?.items ?? []).map((i: any) => [i.section, i.item, i.unit, i.qty, i.rate])} />
    <Add title="Add BOQ item"><Form fields={[{ k: 'section', label: 'Section', options: project.sections }, { k: 'item', label: 'Item' }, { k: 'unit', label: 'Unit' }, { k: 'qty', label: 'Quantity', type: 'number' }, { k: 'rate', label: 'Rate', type: 'number' }]} onSubmit={(v) => act(async () => { await api(`/boq/${pid}`, v); reload(); })} /></Add>
    <Add title="Import from Excel"><p>Copy the cells from Excel and paste them here, or paste CSV. Columns: section, item, unit, quantity, rate.</p>
    <Form button="Import" fields={[{ k: 'csv', label: 'Rows', type: 'area' }]} onSubmit={async (v) => { try { const r = await api(`/boq/${pid}/import`, v); say(r.errors.length ? `Nothing imported. ${r.errors.join('; ')}` : `Imported ${r.imported} rows`); reload(); return !r.errors.length; } catch (e: any) { say(e.message); return false; } }} /></Add>
    <button className="alt" onClick={download}>Export CSV</button>
  </>;
}
export const Boq = () => <ProjectPicker>{(pid, p) => <BoqFor pid={pid} project={p} />}</ProjectPicker>;

export function Workers() {
  const [list, reload] = useData<any[]>('/workers'); const act = useAct();
  return <>
    <p className="hint">This is your company's own register, private to you. To search registered workers across the platform, use <a href="#/recruit">Find and recruit workforce</a>.</p>
    <Table head={['Name', 'Mobile', 'Skill', 'Daily rate (Rs)', 'Mastri']} rows={(list ?? []).map((w) => [w.name, w.phone, w.skill, w.rate, w.mastri])} />
    <Add title="Add worker"><Form fields={[{ k: 'name', label: 'Name' }, { k: 'phone', label: 'Mobile' }, { k: 'skill', label: 'Skill', options: SKILLS }, { k: 'rate', label: 'Daily rate (Rs)', type: 'number' }, { k: 'mastri', label: 'Mastri', optional: true }]} onSubmit={(v) => act(async () => { await api('/workers', v); reload(); })} /></Add>
  </>;
}

// Attendance entries are queued on the phone and sent when there is a connection.
const queue = (): any[] => { try { return JSON.parse(store.get('queue') ?? '[]'); } catch { return []; } };
const saveQueue = (q: any[]) => store.set('queue', JSON.stringify(q));
async function flushQueue() {
  const problems: string[] = [];
  for (const item of queue()) {
    try { await api('/attendance', item.body); }
    catch (e: any) { if (!e.status || e.status === 401) break; problems.push(`${item.label}: ${e.message}`); }
    saveQueue(queue().filter((x) => x.key !== item.key));
  }
  return problems;
}

function AttendanceFor({ pid }: { pid: string }) {
  const { t, say, user } = useApp(); const [day, setDay] = useState(today());
  const [workers] = useData<any[]>('/workers'); const [rows, reload] = useData<any[]>(`/attendance/${pid}/${day}`);
  const [draft, setDraft] = useState<Record<string, any>>({}); const [queued, setQueued] = useState(queue().length);
  const sync = async () => { const p = await flushQueue(); setQueued(queue().length); if (p.length) say(p.join('; ')); reload(); };
  useEffect(() => { sync(); window.addEventListener('online', sync); return () => window.removeEventListener('online', sync); }, [pid, day]);
  const save = async (w: any) => {
    const saved = rows?.find((r) => r.workerId === w.id);
    const d = { status: 'present', late: 0, ot: 0, ...saved, ...draft[`${day}${w.id}`] };
    const key = `${pid}_${w.id}_${day}`;
    saveQueue([...queue().filter((x) => x.key !== key), { key, label: w.name, body: { projectId: pid, workerId: w.id, date: day, status: d.status, late: Number(d.late), ot: Number(d.ot), baseVersion: saved?.version } }]);
    say(navigator.onLine ? 'Saving...' : 'Saved on this phone. It will sync when online.');
    await sync();
  };
  return <>
    <div className="row"><label>Date<input type="date" max={today()} value={day} onChange={(e) => { setDay(e.target.value); setDraft({}); }} /></label>{queued > 0 && <button className="alt" onClick={sync}>Sync {queued} waiting</button>}</div>
    {(workers ?? []).map((w) => {
      const saved = rows?.find((r) => r.workerId === w.id);
      const d = { status: 'present', late: 0, ot: 0, ...saved, ...draft[`${day}${w.id}`] };
      const set = (k: string, v: any) => setDraft((s) => ({ ...s, [`${day}${w.id}`]: { ...s[`${day}${w.id}`], [k]: v } }));
      return <div className="card row" key={w.id}>
        <b style={{ flexBasis: '100%' }}>{w.name} · {w.skill} {saved && <span className="tag">Rs {saved.wage} · {saved.approved ? 'Approved' : 'Awaiting approval'}</span>}</b>
        <label>Status<select value={d.status} disabled={saved?.approved} onChange={(e) => set('status', e.target.value)}><option value="present">{t('Present')}</option><option value="half">{t('Half day')}</option><option value="absent">{t('Absent')}</option></select></label>
        <label>{t('Late hours')}<input type="number" min="0" max="8" value={d.late} disabled={saved?.approved} onChange={(e) => set('late', e.target.value)} /></label>
        <label>{t('Overtime hours')}<input type="number" min="0" max="12" value={d.ot} disabled={saved?.approved} onChange={(e) => set('ot', e.target.value)} /></label>
        {!saved?.approved && ['owner', 'manager', 'supervisor'].includes(user.role) && <button onClick={() => save(w)}>{t('Save')}</button>}
      </div>;
    })}
  </>;
}
export const Attendance = () => <ProjectPicker>{(pid) => <AttendanceFor pid={pid} />}</ProjectPicker>;

export function Wages() {
  const { t, user } = useApp(); const act = useAct();
  const [pending, rp] = useData<any[]>('/pending'); const [wages, rw] = useData<any[]>('/wages'); const [workers] = useData<any[]>('/workers');
  const name = (id: string) => workers?.find((w) => w.id === id)?.name ?? id;
  return <>
    <h3>Awaiting approval ({pending?.length ?? 0})</h3>
    <Table head={['Date', 'Worker', 'Status', 'OT', 'Wage (Rs)']} rows={(pending ?? []).map((a) => [a.date, name(a.workerId), a.status, a.ot, a.wage])} />
    {!!pending?.length && ['owner', 'manager'].includes(user.role) && <button onClick={() => act(async () => { await api('/attendance/approve', { items: pending.map(({ id, version }) => ({ id, version })) }); rp(); rw(); }, 'Approved')}>{t('Approve all pending')}</button>}
    <h3>{t('Wages')}</h3>
    <Table head={['Worker', 'Pending', 'Approved', 'Paid', 'Due']} rows={(wages ?? []).map((w) => [w.name, w.pending, w.approved, w.paid, <b>{w.due}</b>])} />
    {['owner', 'manager', 'accountant', 'auditor'].includes(user.role) && <p><a href="#/payments">{t('Pay wages and see payment records')}</a></p>}
  </>;
}

function DprFor({ pid }: { pid: string }) {
  const { lang, say, t } = useApp(); const act = useAct(); const [list, reload] = useData<any[]>(`/dpr/${pid}`); const [note, setNote] = useState('');
  return <>
    <div className="card"><textarea rows={4} style={{ width: '100%' }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Today's work, problems, material needed" />
      <div className="row"><button className="alt" onClick={() => listen(lang, (s) => setNote((n) => `${n} ${s}`.trim()), say)}><Mic size={18} />{t('Voice')}</button><button onClick={() => act(async () => { await api(`/dpr/${pid}`, { date: today(), note }); setNote(''); reload(); })}>{t('Save')}</button></div></div>
    <Table head={['Date', 'Report', 'By']} rows={(list ?? []).map((d) => [d.date, d.note, d.by])} />
    <Photos pid={pid} />
  </>;
}
export const Dpr = () => <ProjectPicker>{(pid) => <DprFor pid={pid} />}</ProjectPicker>;

export function Team() {
  const [list, reload] = useData<any[]>('/team'); const act = useAct();
  return <><Table head={['Name', 'Mobile', 'Role']} rows={(list ?? []).map((u) => [u.name, u.phone, u.role])} />
    <Add title="Add team member"><Form fields={[{ k: 'name', label: 'Name' }, { k: 'phone', label: 'Mobile' }, { k: 'pin', label: 'PIN (6 digits or more)', type: 'password' }, { k: 'role', label: 'Role', options: ['supervisor', 'manager', 'engineer', 'storekeeper', 'accountant', 'auditor'] }]} onSubmit={(v) => act(async () => { await api('/team', v); reload(); })} /></Add>
    <Add title="Set a new PIN for someone"><Form button="Set new PIN" fields={[{ k: 'id', label: 'Person', options: (list ?? []).filter((u) => u.role !== 'owner').map((u) => [u.id, u.name]) }, { k: 'pin', label: 'New PIN (6 digits or more)', type: 'password' }]} onSubmit={(v) => act(async () => { await api('/team/reset-pin', v); }, 'PIN changed')} /></Add></>;
}
export function Audit() {
  const [list] = useData<any[]>('/audit');
  return <Table head={['When', 'Who', 'Action']} rows={(list ?? []).map((a) => [new Date(a.at).toLocaleString(), a.byName, a.action])} />;
}
