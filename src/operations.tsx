import { useState } from 'react';
import { api, useData, useAct, useApp, Form, Table, Add, today } from './ui.tsx';
import { ProjectPicker } from './construction.tsx';

export function Procure() {
  const act = useAct(); const [vendors, reload] = useData<any[]>('/vendors'); const [result, setResult] = useState<any>(null);
  const checks = ['licence', 'tax', 'safety', 'finance', 'legal'];
  return <>
    <div className="card">Material stock, indents and "how long will it last" are now in <a href="#/stores">Stores</a>.</div>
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
    <h3>Running account bills</h3><p className="hint">A certified bill goes into the books as contract income.</p><Table head={['No.', 'Work to date', 'This bill', 'Retention', 'Advance', 'Net before tax', 'Status']} rows={(bills ?? []).map((b) => [b.number, b.workToDate, b.current, b.retention, b.advanceRecovery, <b>{b.net}</b>, b.status === 'certified' ? <span className="tag">certified</span> : ['owner', 'manager'].includes(user.role) ? <button className="alt small" onClick={() => act(async () => { await api('/bill-certify', { id: b.id }); rb(); }, 'Certified')}>Certify</button> : <span className="tag">draft</span>])} />
    {canWrite && <Add title="Draft a running bill"><Form fields={[{ k: 'workToDate', label: 'Work done to date (Rs)', type: 'number' }, { k: 'retentionPct', label: 'Retention %', type: 'number', value: 5 }, { k: 'advanceRecovery', label: 'Advance recovery (Rs)', type: 'number', value: 0 }]} onSubmit={(v) => act(async () => { await api(`/bills/${pid}`, v); rb(); })} /></Add>}
  </>;
}

export function Finance() {
  const { user } = useApp(); const act = useAct(); const [ledger, reload] = useData('/ledger');
  return <>
    <ProjectPicker>{(pid) => <FinanceFor pid={pid} />}</ProjectPicker>
    <p><a href="#/accounts">Open Accounts and cash flow for the full books</a></p><h3>Journal balances typed here (debit is positive)</h3><Table head={['Account', 'Balance']} rows={Object.entries(ledger?.balances ?? {}).map(([a, b]) => [a, b as number])} />
    <Table head={['Date', 'Narration', '']} rows={(ledger?.entries ?? []).map((e: any) => [e.date, e.memo, !e.reversalOf && ['owner', 'accountant'].includes(user.role) ? <button className="alt" onClick={() => act(async () => { await api('/ledger/reverse', { id: e.id }); reload(); }, 'Reversed')}>Reverse</button> : null])} />
    {['owner', 'accountant'].includes(user.role) && <Add title="New ledger entry"><Form fields={[{ k: 'date', label: 'Date', type: 'date', value: today() }, { k: 'memo', label: 'Narration' }, { k: 'dr', label: 'Debit account' }, { k: 'cr', label: 'Credit account' }, { k: 'amt', label: 'Amount (Rs)', type: 'number' }]}
      onSubmit={(v) => act(async () => { await api('/ledger', { date: v.date, memo: v.memo, lines: [{ account: v.dr, debit: v.amt }, { account: v.cr, credit: v.amt }] }); reload(); })} /></Add>}
  </>;
}

export function ProcurePlan() {
  const { t, user } = useApp(); const act = useAct();
  return <ProjectPicker>{(pid) => <PlanBody pid={pid} t={t} role={user.role} act={act} />}</ProjectPicker>;
}
function PlanBody({ pid, t, role, act }: { pid: string; t: (s: string) => string; role: string; act: ReturnType<typeof useAct> }) {
  const [d, reload] = useData<any>(`/procure/plan/${pid}`);
  const n = (v: number | null) => (v === null ? t('Not enough data') : v.toLocaleString('en-IN'));
  return <>
    {d && <>
      <p className="hint">{d.method} {t('As of')} {d.asOf}. {d.boqLines} BOQ lines.</p>
      {!!d.missing.length && <p><span className="tag watch">{t('Missing information')}</span> {d.missing.join('. ')}</p>}
      <h3>1. {t('Material need and stock')}</h3>
      <Table head={['Material', 'Estimated need', 'In stock', 'Days left', 'Suggested order', 'BOQ lines']} rows={d.materials.map((m: any) => [`${m.label} (${m.unit})`, n(m.totalNeed), n(m.onHand), m.daysLeft ?? '-', n(m.order), m.boqLines.map((b: any) => b.item).join('; ') || '-'])} />
      <h3>2. {t('Quotations, levelled and verified')}</h3>
      {d.enquiries.map((e: any) => <div className="card" key={e.enquiry}><b>{e.enquiry}</b>{e.ordered && <> <span className="tag">order {e.ordered}</span></>}
        <Table head={['Vendor', 'Quoted', 'Like for like', 'Lead days', 'Vendor check']} rows={e.bids.map((b: any) => [b.vendor, n(b.amount), n(b.levelled), b.leadDays, b.vendorCheck])} />
        <p>{e.recommended ? <b>{t('Recommended')}: {e.recommended}. </b> : null}{e.why}.</p>
        {e.checks.map((x: any) => <div className="pair" key={x.name}><span>{t(x.name)}<br /><small className="hint">{x.detail}</small></span><span className={`tag ${x.result === 'pass' ? 'good' : 'watch'}`}>{x.result}</span></div>)}
        {e.canDraft && ['owner', 'manager'].includes(role) && <><button onClick={() => act(async () => { await api('/procure/plan/order', { projectId: pid, enquiry: e.enquiry, vendor: e.recommended }); reload(); }, 'Draft order created. Nothing was sent to the vendor.')}>{t('Approve draft order')}</button>{e.deliveryRisk && <p className="alert">{t('Delivery may be later than the stock lasts.')}</p>}</>}
      </div>)}
      {d.lateOrders.map((o: any) => <p className="alert" key={o.enquiry}>{o.enquiry}: {o.vendor} was due {o.due}</p>)}
      <h3>3. {t('Workforce for this project')}</h3>
      <Table head={['Requirement', 'Skill', 'Required', 'Confirmed', 'Listed as matching']} rows={d.workforce.map((w: any) => [w.title, w.skill, w.required, w.confirmed, w.matchingListed])} />
      {d.cost && <><h3>4. {t('Cost effect')}</h3><div className="card">{([['Approved cost budget', d.cost.budget], ['Actual cost recorded', d.cost.actual], ['Committed, not yet billed', d.cost.committed], ['Recommended, not yet ordered', d.cost.proposed]] as [string, number | null][]).map(([k, v]) => <div className="pair" key={k}><span>{t(k)}</span><b>{v === null ? t('Not enough data') : `₹${n(v)}`}</b></div>)}
        <p>{d.cost.withinBudget === null ? t('No budget to compare with.') : d.cost.withinBudget ? t('Inside the approved budget.') : <span className="alert">{t('Above the approved budget.')}</span>}</p></div></>}
      <p><a href="#/procure">{t('Check bid documents with cited sources')}</a></p>
    </>}
  </>;
}
