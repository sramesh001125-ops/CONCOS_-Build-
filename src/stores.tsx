import { useEffect, useRef, useState } from 'react';
import { api, useData, useAct, useApp, Form, Table, Add, SAMPLE } from './ui.tsx';
import { ProjectPicker } from './construction.tsx';
import { NORMS, type Material } from '../shared/materials.ts';

const TYPE_NAME: Record<string, string> = { opening: 'Opening stock', receipt: 'Received', issue: 'Issued / used', return: 'Returned', adjust: 'Correction' };
const rid = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

// Choose materials by category or search, tick them, and type each quantity.
function Picker({ items, only, chosen, set }: { items: Material[]; only?: Record<string, number>; chosen: Record<string, string>; set: (c: Record<string, string>) => void }) {
  const { t } = useApp();
  const [cat, setCat] = useState(''); const [find, setFind] = useState('');
  const pool = only ? items.filter((i) => i.id in only) : items;
  const cats = [...new Set(pool.map((i) => i.cat))];
  const current = cat || cats[0] || '';
  const shown = only ? pool : pool.filter((i) => (find ? `${i.name} ${i.cat}`.toLowerCase().includes(find.toLowerCase()) : i.cat === current));
  const toggle = (id: string, on: boolean) => { const next = { ...chosen }; if (on) next[id] = ''; else delete next[id]; set(next); };
  return <div className="card">
    {!only && <div className="row"><label>{t('Category')}<select value={current} onChange={(e) => { setCat(e.target.value); setFind(''); }}>{cats.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label>{t('Search')}<input value={find} onChange={(e) => setFind(e.target.value)} placeholder="cement, wire, marble" /></label></div>}
    {shown.map((i) => <div className="pick" key={i.id}>
      <label className="check"><input type="checkbox" checked={i.id in chosen} onChange={(e) => toggle(i.id, e.target.checked)} /><span>{i.name} <small>({i.unit}){only ? ` · up to ${only[i.id]}` : ''}</small></span></label>
      {i.id in chosen && <input type="number" step="any" inputMode="decimal" aria-label={`Quantity of ${i.name}`} placeholder={i.unit} value={chosen[i.id]} onChange={(e) => set({ ...chosen, [i.id]: e.target.value })} />}
    </div>)}
    {!shown.length && <p>No material found. Add it under "People and settings".</p>}
  </div>;
}

function Entry({ d, pid, kind, done }: { d: any; pid: string; kind: 'indent' | 'receipt' | 'issue' | 'other'; done: (x: any) => void }) {
  const { t, user, say } = useApp(); const act = useAct();
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [day, setDay] = useState(kind === 'indent' ? '' : d.today); const [ref, setRef] = useState(''); const [to, setTo] = useState('');
  const [indentId, setIndent] = useState(''); const [type, setType] = useState(['owner', 'manager'].includes(user.role) ? 'opening' : 'return');
  const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  const request = useRef(rid());
  const approved = d.indents.filter((i: any) => i.status === 'approved');
  const indent = approved.find((i: any) => i.id === indentId);
  const only = kind === 'receipt' && indent ? Object.fromEntries(indent.lines.map((l: any) => [l.itemId, l.approvedQty - l.received]).filter((x: any) => x[1] > 0))
    : kind === 'issue' ? Object.fromEntries(d.stock.filter((s: any) => s.closing > 0).map((s: any) => [s.id, s.closing])) : undefined;
  const lines = Object.entries(chosen).map(([itemId, qty]) => ({ itemId, qty }));
  const names = (id: string) => d.items.find((i: any) => i.id === id);
  if (kind !== 'indent' && !d.ready) return <p className="card">First choose the store in-charge and the manager under "People and settings".</p>;
  const send = async () => {
    setBusy(true);
    const body = kind === 'indent' ? { lines, neededBy: day, note: ref, requestId: request.current }
      : { type: kind === 'other' ? type : kind, date: day, lines, ref, issuedTo: to, indentId: indentId || undefined, requestId: request.current };
    const good = await act(async () => done(await api(`/stores/${pid}/${kind === 'indent' ? 'indent' : 'move'}`, body)),
      kind === 'indent' ? 'Indent sent to the manager' : 'Saved. Waiting for both confirmations.');
    setBusy(false);
    if (good) { setChosen({}); setRef(''); setTo(''); setOk(false); request.current = rid(); }
  };
  return <>
    {kind === 'receipt' && <label>{t('Against indent')}<select value={indentId} onChange={(e) => { setIndent(e.target.value); setChosen({}); }}><option value="">Without indent (direct purchase)</option>{approved.map((i: any) => <option key={i.id} value={i.id}>Indent {i.no} · needed {i.neededBy}</option>)}</select></label>}
    {kind === 'other' && <label>{t('Type')}<select value={type} onChange={(e) => setType(e.target.value)}>{(['owner', 'manager'].includes(user.role) ? ['opening', 'return', 'adjust'] : ['return']).map((x) => <option key={x} value={x}>{TYPE_NAME[x]}</option>)}</select></label>}
    {kind === 'other' && type === 'adjust' && <p className="hint">Type a minus quantity if stock is less than shown (damage, loss, counting).</p>}
    <p><b>1.</b> Tick materials and type quantity</p>
    {kind === 'issue' && !d.stock.some((s: any) => s.closing > 0) ? <p className="card">No stock to issue yet.</p> : <Picker items={d.items} only={only} chosen={chosen} set={setChosen} />}
    <p><b>2.</b> Details</p>
    <div className="row">
      <label>{t(kind === 'indent' ? 'Needed by' : 'Date')}<input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
      {kind === 'issue' && <label>{t('Given to (person or work)')}<input value={to} onChange={(e) => setTo(e.target.value)} /></label>}
      <label>{kind === 'receipt' ? 'Supplier, challan no., vehicle' : kind === 'indent' ? 'Note (optional)' : kind === 'issue' ? 'Where used (optional)' : 'Reason'}<input value={ref} onChange={(e) => setRef(e.target.value)} /></label>
    </div>
    {lines.length > 0 && <div className="card"><b>3. Check</b>{lines.map((l) => <div key={l.itemId}>{names(l.itemId)?.name}: <b>{l.qty || '?'}</b> {names(l.itemId)?.unit}</div>)}
      <label className="check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /><span>{t('I have checked these quantities')}</span></label>
      <button disabled={!ok || busy || lines.some((l) => !l.qty)} onClick={() => (day ? send() : say('Choose the date'))}>{t(kind === 'indent' ? 'Send indent' : 'Send for confirmation')}</button></div>}
  </>;
}

function Confirm({ d, done }: { d: any; done: (x: any) => void }) {
  const { user, t } = useApp(); const act = useAct();
  const [codes, setCodes] = useState<Record<string, string>>({});
  const waiting = d.moves.filter((m: any) => m.status === 'pending');
  return <>
    <p className="hint">Your code is in Messages (practice SMS). Both the store in-charge and the manager must enter their own code.</p>
    {!waiting.length && <p>Nothing is waiting.</p>}
    {waiting.map((m: any) => <div className="card" key={m.id}>
      <b>No. {m.no} · {TYPE_NAME[m.type]} · {m.date}</b>
      {m.lines.map((l: any) => <div key={l.itemId}>{l.name}: <b>{l.qty}</b> {l.unit}</div>)}
      <small>Entered by {m.makerName}{m.issuedTo ? ` · to ${m.issuedTo}` : ''}{m.ref ? ` · ${m.ref}` : ''}<br />Waiting for: {m.waitingFor.join(', ')}</small>
      {m.myTurn && <div className="row"><label>{t('Your 6-digit code')}<input inputMode="numeric" maxLength={6} value={codes[m.id] ?? ''} onChange={(e) => setCodes({ ...codes, [m.id]: e.target.value })} /></label>
        <button onClick={() => act(async () => done(await api('/stores/confirm', { id: m.id, code: codes[m.id] })), 'Confirmed')}>{t('Confirm')}</button></div>}
      {(m.myTurn || m.maker === user.id || user.role === 'owner') && <button className="alt" onClick={() => act(async () => done(await api('/stores/reject', { id: m.id })), 'Entry stopped')}>{m.maker === user.id ? 'Cancel entry' : 'Reject'}</button>}
    </div>)}
    <h3>Recent entries</h3>
    <Table head={['No.', 'Date', 'Type', 'Materials', 'Status']} rows={d.moves.filter((m: any) => m.status !== 'pending').slice(0, 30).map((m: any) => [m.no, m.date, TYPE_NAME[m.type], m.lines.map((l: any) => `${l.name} ${l.qty}`).join(', '), <span className={m.status === 'confirmed' ? 'ok' : 'alert'}>{m.status}{m.restored ? ' (from backup)' : ''}</span>])} />
  </>;
}

function Indents({ d, pid, done }: { d: any; pid: string; done: (x: any) => void }) {
  const act = useAct(); const [qty, setQty] = useState<Record<string, Record<string, string>>>({});
  return <>
    <Add title="New indent (material request)"><Entry d={d} pid={pid} kind="indent" done={done} /></Add>
    {d.indents.map((i: any) => <div className="card" key={i.id}>
      <b>Indent {i.no}</b> <span className={`tag ${i.status === 'rejected' ? 'alert' : i.status === 'submitted' ? 'warn' : 'ok'}`}>{i.status}</span>
      <div><small>By {i.raisedByName}{i.decidedByName ? ` · decided by ${i.decidedByName}` : ''} · needed {i.neededBy}{i.note ? ` · ${i.note}` : ''}</small></div>
      {i.lines.map((l: any) => <div className="pick" key={l.itemId}><span>{l.name}: asked {l.qty} {l.unit}{i.status !== 'submitted' ? `, approved ${l.approvedQty}, received ${l.received}` : ''}</span>
        {i.canDecide && <input type="number" step="any" aria-label={`Approved ${l.name}`} value={qty[i.id]?.[l.itemId] ?? l.qty} onChange={(e) => setQty({ ...qty, [i.id]: { ...qty[i.id], [l.itemId]: e.target.value } })} />}</div>)}
      {i.canDecide && <div className="row"><button onClick={() => act(async () => done(await api('/stores/indent-decide', { id: i.id, approve: true, qty: qty[i.id] })), 'Approved')}>Approve</button>
        <button className="alt" onClick={() => act(async () => done(await api('/stores/indent-decide', { id: i.id, approve: false })), 'Rejected')}>Reject</button></div>}
    </div>)}
  </>;
}

function Register({ d, pid }: { d: any; pid: string }) {
  const [day, setDay] = useState(d.today); const [rows] = useData<any[]>(day ? `/stores/${pid}/register/${day}` : null);
  const cols = ['item', 'unit', 'opening', 'received', 'issued', 'returned', 'adjusted', 'closing'];
  const download = () => {
    const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s) && typeof v !== 'number') s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + [cols.join(','), ...(rows ?? []).map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n')], { type: 'text/csv' }));
    a.download = `stock-register-${day}.csv`; a.click();
  };
  return <><label>Date<input type="date" value={day} max={d.today} onChange={(e) => setDay(e.target.value)} /></label>
    <Table head={['Material', 'Opening', 'Received', 'Used', 'Returned', 'Correction', 'Closing']} rows={(rows ?? []).map((r) => [`${r.item} (${r.unit})`, r.opening, r.received, r.issued, r.returned, r.adjusted, <b>{r.closing}</b>])} />
    <button className="alt" onClick={download}>Download CSV</button></>;
}

function HowLong({ d }: { d: any }) {
  return <>
    <p className="hint">Stock agent (a fixed rule, not an AI model). Figures per square foot are starting estimates; set your own under "People and settings".</p>
    {!d.setup.areaSqft && <p className="card">Give the built-up area under "People and settings" to see need for the whole building.</p>}
    {d.forecast.map((f: any) => <div className="card" key={f.key}>
      <b className={f.level}>{f.label}: {!f.onHand && !f.used ? 'none received yet' : f.daysLeft === null ? 'not enough information' : f.onHand <= 0 ? 'no stock' : `lasts about ${f.daysLeft} day(s)`}</b>
      <div>In stock {f.onHand} {f.unit}{f.runsOut && f.onHand > 0 ? ` · runs out around ${f.runsOut}` : ''}</div>
      {f.totalNeed !== null && <div>Whole building about {f.totalNeed} · used {f.used} · still needed {f.remaining}</div>}
      {f.order > 0 && <div><b>Suggested indent: {f.order} {f.unit}</b></div>}
      {f.notes.map((n: string) => <div key={n} className={f.level}>{n}</div>)}
      <small>{f.basis === 'none' ? 'No use recorded yet' : `${f.perDay} ${f.unit} a day, from ${f.basis}`} · confidence {Math.round(f.confidence * 100)}%</small>
    </div>)}
  </>;
}

function Settings({ d, pid, done }: { d: any; pid: string; done: (x: any) => void }) {
  const { user } = useApp(); const act = useAct();
  const s = d.setup;
  const who = (roles: string[]): [string, string][] => [['', 'Choose'], ...d.people.filter((p: any) => roles.includes(p.role)).map((p: any) => [p.id, `${p.name} (${p.role})`] as [string, string])];
  return <>
    <div className="card">Store in-charge: <b>{s.keeperName || 'not chosen'}</b><br />Manager: <b>{s.managerName || 'not chosen'}</b><br />Built-up area: <b>{s.areaSqft || 'not given'}</b> sq ft · supply takes <b>{s.leadDays}</b> days</div>
    {['owner', 'manager'].includes(user.role) ? <>
      <p>Two different people are needed. {d.people.length < 2 && user.role === 'owner' && <>Add the second person first under <a href="#/team">Team</a> (role: storekeeper).</>}</p>
      <Form key={`${s.version}`} fields={[
        { k: 'keeperId', label: 'Store in-charge', options: who(['owner', 'manager', 'engineer', 'supervisor', 'storekeeper']), value: s.keeperId },
        { k: 'managerId', label: 'Manager who confirms', options: who(['owner', 'manager']), value: s.managerId },
        { k: 'areaSqft', label: 'Built-up area (sq ft)', type: 'number', value: s.areaSqft },
        { k: 'leadDays', label: 'Days to get supply', type: 'number', value: s.leadDays },
        { k: 'progress', label: 'Work progress % (for wastage check)', type: 'number', value: s.progress, optional: true },
        ...Object.entries(NORMS).map(([k, n]) => ({ k: `n_${k}`, label: `${n.label}: ${n.unit} per sq ft`, type: 'number' as const, value: s.norms?.[k] ?? n.perSqft, optional: true })),
      ]} onSubmit={(v) => act(async () => done(await api(`/stores/${pid}/setup`, { ...v, norms: Object.fromEntries(Object.keys(NORMS).map((k) => [k, v[`n_${k}`]])) })))} />
    </> : <p>Only the owner or a manager can change these.</p>}
    {['owner', 'manager', 'engineer', 'storekeeper'].includes(user.role) && <>
      <Add title="Add my own material"><Form fields={[{ k: 'name', label: 'Material name' }, { k: 'unit', label: 'Unit', options: ['nos', 'kg', 'bags', 'cft', 'cum', 'sqft', 'metre', 'litre', 'tonne', 'sets'] }]} onSubmit={(v) => act(async () => done(await api(`/stores/${pid}/item`, v)))} /></Add>
      <Add title="Set a minimum level"><Form fields={[{ k: 'itemId', label: 'Material', options: d.items.map((i: any) => [i.id, `${i.name} (${i.unit})`] as [string, string]) }, { k: 'min', label: 'Warn when below', type: 'number' }]} onSubmit={(v) => act(async () => done(await api(`/stores/${pid}/item`, v)))} /></Add>
    </>}
  </>;
}

const TABS: [string, string][] = [['stock', 'Stock now'], ['indent', 'Indent'], ['receipt', 'Receive'], ['issue', 'Issue / use'], ['confirm', 'Confirm'], ['register', 'Daily register'], ['howlong', 'How long?'], ['other', 'Return / correct'], ['settings', 'People and settings']];

function StoresFor({ pid }: { pid: string }) {
  const { t, say, user } = useApp();
  const [d, setD] = useState<any>(null); const [tab, setTab] = useState('stock');
  useEffect(() => {
    let live = true;
    const load = () => api(`/stores/${pid}`).then((x) => live && setD(x)).catch((e) => live && say(e.message));
    load();
    const timer = SAMPLE ? 0 : window.setInterval(load, 15000);
    return () => { live = false; clearInterval(timer); };
  }, [pid]);
  if (!d) return <p data-loading>Loading…</p>;
  const waiting = d.moves.filter((m: any) => m.status === 'pending').length;
  return <>
    <div className="chips">{TABS.filter(([id]) => !['indent', 'receipt', 'issue', 'other'].includes(id) || !['accountant', 'auditor'].includes(user.role)).map(([id, label]) => <button key={id} className={tab === id ? '' : 'alt'} onClick={() => setTab(id)}>{t(label)}{id === 'confirm' && waiting ? ` (${waiting})` : ''}</button>)}</div>
    {tab === 'stock' && <>
      {!d.ready && <p className="hint">Start here: open "People and settings" and choose who is responsible.</p>}
      <p><small>Today {d.today}. Opening is yesterday's closing. Updates by itself.</small></p>
      <Table head={['Material', 'Opening', 'In today', 'Used today', 'Closing']} rows={d.stock.map((s: any) => [`${s.name} (${s.unit})`, s.opening, s.received + s.returned + s.adjusted, s.issued, <b>{s.closing}</b>])} />
    </>}
    {tab === 'indent' && <Indents d={d} pid={pid} done={setD} />}
    {(['receipt', 'issue', 'other'] as const).map((k) => tab === k && <Entry key={k} d={d} pid={pid} kind={k} done={setD} />)}
    {tab === 'confirm' && <Confirm d={d} done={setD} />}
    {tab === 'register' && <Register d={d} pid={pid} />}
    {tab === 'howlong' && <HowLong d={d} />}
    {tab === 'settings' && <Settings d={d} pid={pid} done={setD} />}
  </>;
}

export const Stores = () => <ProjectPicker>{(pid) => <StoresFor pid={pid} />}</ProjectPicker>;
