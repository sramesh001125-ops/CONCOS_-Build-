import { useState } from 'react';
import { api, useData, useAct, useApp, Form, Table, Add, today } from './ui.tsx';
import { ProjectPicker } from './construction.tsx';

function Stock({ pid }: { pid: string }) {
  const [list, reload] = useData<any[]>(`/stock/${pid}`); const act = useAct();
  return <><h3>Material need</h3><Table head={['Material', 'Required', 'On hand', 'In transit', 'To order']} rows={(list ?? []).map((s) => [`${s.name} (${s.unit})`, s.required, s.onHand, s.inTransit, <b>{s.toOrder}</b>])} />
    <Add title="Add or update material"><Form fields={[{ k: 'name', label: 'Material' }, { k: 'unit', label: 'Unit' }, { k: 'required', label: 'Required', type: 'number' }, { k: 'onHand', label: 'On hand', type: 'number' }, { k: 'inTransit', label: 'In transit', type: 'number' }]} onSubmit={(v) => act(async () => { await api(`/stock/${pid}`, v); reload(); })} /></Add></>;
}

export function Procure() {
  const act = useAct(); const [vendors, reload] = useData<any[]>('/vendors'); const [result, setResult] = useState<any>(null);
  const checks = ['licence', 'tax', 'safety', 'finance', 'legal'];
  return <>
    <ProjectPicker>{(pid) => <Stock pid={pid} />}</ProjectPicker>
    <h3>Vendor pre-qualification</h3><p>Pass needs "yes" with evidence on all five checks. Any "no" is a fail; anything else is flagged.</p>
    <Table head={['Vendor', 'Result']} rows={(vendors ?? []).map((v) => [v.name, <b className={v.verdict === 'pass' ? 'ok' : v.verdict === 'fail' ? 'alert' : 'warn'}>{v.verdict}</b>])} />
    <Add title="Check a vendor"><Form fields={[{ k: 'name', label: 'Vendor name' }, ...checks.flatMap((k) => [{ k, label: `${k} check`, options: ['unknown', 'yes', 'no'] }, { k: `${k}E`, label: `${k} evidence`, optional: true }])]}
      onSubmit={(v) => act(async () => { await api('/vendors', { name: v.name, checks: Object.fromEntries(checks.map((k) => [k, { result: v[k], evidence: v[`${k}E`] }])) }); reload(); })} /></Add>
    <Add title="Compare two bids"><Form button="Compare" fields={['A', 'B'].flatMap((x) => [{ k: `v${x}`, label: `Bidder ${x}` }, { k: `a${x}`, label: `Bid ${x} amount`, type: 'number' as const }, { k: `i${x}`, label: `Bid ${x} leaves out`, optional: true }, { k: `c${x}`, label: `Cost of that (blank if unknown)`, type: 'number' as const, optional: true }])}
      onSubmit={(v) => act(async () => setResult(await api('/bids/level', { bids: ['A', 'B'].map((x) => ({ vendor: v[`v${x}`], amount: v[`a${x}`], exclusions: v[`i${x}`] ? [{ item: v[`i${x}`], cost: v[`c${x}`] || null }] : [] })) })), 'Compared')} /></Add>
    {result && <><Table head={['Bidder', 'Quoted', 'Like-for-like', 'Not priced']} rows={result.rows.map((r: any) => [r.vendor, r.amount, r.levelled, r.unpriced.join(', ') || '-'])} />
      <p>Lowest like-for-like: <b>{result.lowest}</b>. {result.needsHuman && <span className="warn">A person must price the missing items before any decision.</span>}</p></>}
  </>;
}

function FinanceFor({ pid }: { pid: string }) {
  const { user } = useApp(); const act = useAct();
  const [ms, rm] = useData<any[]>(`/milestones/${pid}`); const [bills, rb] = useData<any[]>(`/bills/${pid}`);
  const canWrite = ['owner', 'accountant'].includes(user.role);
  return <>
    <h3>Payment milestones</h3><Table head={['Milestone', '%']} rows={(ms ?? []).map((m) => [m.name, m.pct])} />
    {canWrite && <Add title="Set milestones"><Form fields={[{ k: 'text', label: 'One per line: name, percent (total 100)', type: 'area' }]} onSubmit={(v) => act(async () => { await api(`/milestones/${pid}`, { list: String(v.text).split('\n').filter((l) => l.trim()).map((l) => ({ name: l.slice(0, l.lastIndexOf(',')), pct: l.slice(l.lastIndexOf(',') + 1).trim() })) }); rm(); })} /></Add>}
    <h3>Running account bills (draft)</h3><Table head={['No.', 'Work to date', 'This bill', 'Retention', 'Advance', 'Net before tax']} rows={(bills ?? []).map((b) => [b.number, b.workToDate, b.current, b.retention, b.advanceRecovery, <b>{b.net}</b>])} />
    {canWrite && <Add title="Draft a running bill"><Form fields={[{ k: 'workToDate', label: 'Work done to date (Rs)', type: 'number' }, { k: 'retentionPct', label: 'Retention %', type: 'number', value: 5 }, { k: 'advanceRecovery', label: 'Advance recovery (Rs)', type: 'number', value: 0 }]} onSubmit={(v) => act(async () => { await api(`/bills/${pid}`, v); rb(); })} /></Add>}
  </>;
}

export function Finance() {
  const { user } = useApp(); const act = useAct(); const [ledger, reload] = useData('/ledger');
  return <>
    <ProjectPicker>{(pid) => <FinanceFor pid={pid} />}</ProjectPicker>
    <h3>Ledger balances (debit is positive)</h3><Table head={['Account', 'Balance']} rows={Object.entries(ledger?.balances ?? {}).map(([a, b]) => [a, b as number])} />
    <Table head={['Date', 'Narration', '']} rows={(ledger?.entries ?? []).map((e: any) => [e.date, e.memo, !e.reversalOf && ['owner', 'accountant'].includes(user.role) ? <button className="alt" onClick={() => act(async () => { await api('/ledger/reverse', { id: e.id }); reload(); }, 'Reversed')}>Reverse</button> : null])} />
    {['owner', 'accountant'].includes(user.role) && <Add title="New ledger entry"><Form fields={[{ k: 'date', label: 'Date', type: 'date', value: today() }, { k: 'memo', label: 'Narration' }, { k: 'dr', label: 'Debit account' }, { k: 'cr', label: 'Credit account' }, { k: 'amt', label: 'Amount (Rs)', type: 'number' }]}
      onSubmit={(v) => act(async () => { await api('/ledger', { date: v.date, memo: v.memo, lines: [{ account: v.dr, debit: v.amt }, { account: v.cr, credit: v.amt }] }); reload(); })} /></Add>}
  </>;
}

export function Agents() {
  return <ProjectPicker>{(pid) => <AgentsFor pid={pid} />}</ProjectPicker>;
}
function AgentsFor({ pid }: { pid: string }) {
  const act = useAct(); const [list, setList] = useState<any[]>([]);
  return <><p>Agents check records with fixed rules and suggest actions. They cannot approve, pay or change anything.</p>
    <button onClick={() => act(async () => setList(await api('/agents/run', { projectId: pid })), 'Checks done')}>Run checks</button>
    {list.map((f, i) => <div className="card" key={i}><b className={f.severity}>Agent {f.agent}: {f.finding}</b><div>{f.action}</div><small>Confidence {Math.round(f.confidence * 100)}% {f.sources.length > 0 && `· Sources: ${f.sources.join(', ')}`}</small></div>)}</>;
}
