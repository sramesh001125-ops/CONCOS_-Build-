// Accounts, cost management and cash flow: one screen over books the server builds from every module.
import { useState } from 'react';
import { api, useData, useAct, useApp, Form, Table, Add, today } from './ui.tsx';

const n = (v: number) => v.toLocaleString('en-IN');
const TABS = ['Summary', 'Project position', 'Money owed', 'Budget', 'Cash flow', 'Statements', 'Tax and audit', 'Add entry'] as const;
const KINDS: [string, string][] = [['expense', 'Expense'], ['income', 'Income'], ['receipt', 'Money received'], ['payment', 'Money paid']];
const FITS: Record<string, (a: any) => boolean> = {
  expense: (a) => a.type === 'expense' || a.name === 'Materials in stock', income: (a) => a.type === 'income',
  receipt: (a) => ['Receivables', 'Retention receivable', 'TDS receivable', 'Advances from clients', 'Owner capital'].includes(a.name),
  payment: (a) => ['Payables', 'Retention payable', 'TDS payable', 'Output GST', 'Owner capital'].includes(a.name),
};

const Sheet = ({ title, rows, total }: { title: string; rows: { account: string; amount: number }[]; total?: number }) =>
  <div className="card"><b>{title}</b>{!rows.length && <p className="hint">Nothing yet.</p>}
    {rows.map((r) => <div className="pair" key={r.account}><span>{r.account}</span><span>{n(r.amount)}</span></div>)}
    {total !== undefined && <div className="pair"><b>Total</b><b>{n(total)}</b></div>}</div>;

export function Accounts() {
  const { user, t } = useApp(); const act = useAct();
  const [pid, setPid] = useState(''); const [tab, setTab] = useState<(typeof TABS)[number]>('Summary'); const [kind, setKind] = useState('expense');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [d, reload] = useData<any>(`/accounts?projectId=${pid}`);
  const canWrite = ['owner', 'accountant'].includes(user.role), canBudget = canWrite || user.role === 'manager';
  const post = (path: string, body: object) => act(async () => { await api(path, body); reload(); });
  if (!d) return <p data-loading>Loading…</p>;
  const pl = d.profitLoss, bs = d.balanceSheet;
  const tabs = TABS.filter((x) => x !== 'Add entry' || canWrite || canBudget);
  return <>
    <label>{t('Project')}<select value={pid} onChange={(e) => setPid(e.target.value)}><option value="">Whole company</option>{d.projects.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <div className="row" role="tablist">{tabs.map((x) => <button key={x} role="tab" aria-selected={tab === x} className={tab === x ? '' : 'alt'} onClick={() => setTab(x)}>{t(x)}</button>)}</div>

    {tab === 'Summary' && <>
      <div className="kpis">{([['Income', pl.totalIncome], ['Expenses', pl.totalExpense], ['Profit or loss', pl.profit], ['Cash balance', d.cash.received - d.cash.paid]] as [string, number][]).map(([k, v]) =>
        <div className="card" key={k}><small className="hint">{t(k)}</small><br /><strong className={v < 0 ? 'alert' : ''}>₹{n(Math.round(v * 100) / 100)}</strong></div>)}</div>
      <h3>Project profitability</h3><Table head={['Project', 'Income', 'Expenses', 'Profit', 'Margin %']} rows={d.profitability.map((p: any) => [p.name, n(p.income), n(p.expense), <b className={p.profit < 0 ? 'alert' : 'ok'}>{n(p.profit)}</b>, p.marginPct ?? '-'])} />
      <p className="hint">Company profit includes entries not linked to a project: ₹{n(d.company.profit)}.</p>
      <h3>Latest entries</h3><Table head={['Date', 'Narration', 'From', 'Amount']} rows={d.journal.map((j: any) => [j.date, j.memo, j.source, n(j.amount)])} />
      <p className="hint">Entries come from approved attendance, wage payments, certified bills, delivered purchase orders, billed work orders, hired work paid and the vouchers typed here.</p>
    </>}

    {tab === 'Project position' && <>
      <p className="hint">{t('Contract value, cost budget, actual cost and committed cost are different figures. Margin is shown only when the estimate and budget are complete.')}</p>
      {d.position.map((p: any) => <div className="card" key={p.id}><b>{p.name}</b>
        {([['Contract value with approved changes', p.contract], ['BOQ estimate entered', p.boq], ['Approved cost budget', p.budget], ['Actual cost recorded', p.actual], ['Committed, not yet billed', p.committed], ['Estimate to complete', p.toComplete], ['Budget variance', p.budgetVariance], ['Expected margin', p.expectedMargin]] as [string, number | null][]).map(([k, v]) =>
          <div className="pair" key={k}><span>{t(k)}</span><b className={v !== null && v < 0 ? 'alert' : ''}>{v === null ? t('Not enough data') : `₹${n(v)}`}</b></div>)}
        {!!p.missing.length && <p className="hint"><span className="tag watch">{t('Incomplete estimate')}</span> {p.missing.join('. ')}</p>}</div>)}
    </>}

    {tab === 'Money owed' && <>
      <h3>Receivables</h3><Table head={['Party', 'Amount']} rows={d.receivables.map((x: any) => [x.party, n(x.amount)])} />
      <h3>Payables</h3><Table head={['Party', 'Amount']} rows={d.payables.map((x: any) => [x.party, n(x.amount)])} />
      {([['Receivables ageing (days)', d.ageing.receivables], ['Payables ageing (days)', d.ageing.payables]] as [string, any[]][]).map(([title, list]) => <div key={title}><h3>{t(title)}</h3>
        <Table head={['Party', '0-30', '31-60', '61-90', 'Over 90', 'Total']} rows={list.map((x) => [x.party, n(x.upto30), n(x.upto60), n(x.upto90), n(x.over90), <b>{n(x.total)}</b>])} /></div>)}
    </>}

    {tab === 'Budget' && <>
      <h3>Budget against actual spending</h3>
      <Table head={['Category', 'Budget', 'Actual', 'Left']} rows={d.budget.map((x: any) => [x.category, n(x.budget), n(x.actual), <b className={x.left < 0 ? 'alert' : 'ok'}>{n(x.left)}</b>])} />
      {d.boq !== null && <p className="hint">BOQ estimate for this project: ₹{n(d.boq)}.</p>}
      {!pid ? <p className="hint">Choose a project above to set its budget.</p> : canBudget && <Add title="Set a budget"><Form fields={[{ k: 'category', label: 'Expense category', options: d.accounts.filter((a: any) => a.type === 'expense').map((a: any) => a.name) }, { k: 'amount', label: 'Budget (Rs)', type: 'number' }]}
        onSubmit={(v) => post('/accounts/budget', { ...v, projectId: pid })} /></Add>}
    </>}

    {tab === 'Cash flow' && <>
      <div className="card"><div className="pair"><span>Cash received</span><span>{n(d.cash.received)}</span></div><div className="pair"><span>Cash paid</span><span>{n(d.cash.paid)}</span></div></div>
      <Table head={['Date', 'Narration', 'Received', 'Paid']} rows={d.cash.rows.map((x: any) => [x.date, x.memo, x.received ? n(x.received) : '', x.paid ? n(x.paid) : ''])} />
      <h3>{t('Cash flow statement')}</h3>
      <div className="card">{([['From operations', d.cashStatement.operating], ['From investing', d.cashStatement.investing], ['From owner funds', d.cashStatement.financing], ['Net change in cash and bank', d.cashStatement.net]] as [string, number][]).map(([k, v]) => <div className="pair" key={k}><span>{t(k)}</span><span>{n(v)}</span></div>)}</div>
      <h3>Forecast</h3>
      {!d.forecast ? <p className="hint">Choose a project above to see its 7, 30, 60 and 90 day forecast.</p> : <Table head={['Days', 'Receipts', 'Payments and wages', 'Net']} rows={d.forecast.map((w: any) => [w.days, n(w.inflow), n(w.outflow), <b className={w.net < 0 ? 'alert' : 'ok'}>{n(w.net)}</b>])} />}
      <p><a href="#/cashplan">Add expected receipts and payments</a></p>
    </>}

    {tab === 'Statements' && <>
      <h3>Trial balance</h3><Table head={['Account', 'Debit', 'Credit']} rows={[...d.trial.rows.map((r: any) => [r.account, r.debit ? n(r.debit) : '', r.credit ? n(r.credit) : '']), ...(d.trial.rows.length ? [[<b>Total</b>, <b>{n(d.trial.debit)}</b>, <b>{n(d.trial.credit)}</b>]] : [])]} />
      <h3>Profit and loss account</h3><Sheet title="Income" rows={pl.income} total={pl.totalIncome} /><Sheet title="Expenses" rows={pl.expense} total={pl.totalExpense} />
      <div className="card"><div className="pair"><b>Profit or loss</b><b className={pl.profit < 0 ? 'alert' : 'ok'}>{n(pl.profit)}</b></div></div>
      <h3>Balance sheet</h3>{pid && <p className="hint">For one project this shows only entries linked to it.</p>}
      <Sheet title="Assets" rows={bs.assets} total={bs.totalAssets} /><Sheet title="Liabilities" rows={bs.liabilities} /><Sheet title="Owner's funds" rows={bs.equity} />
      <div className="card"><div className="pair"><b>Liabilities and owner's funds</b><b>{n(bs.totalLiabilitiesAndEquity)}</b></div></div>
      <p className="hint">Material bought is counted as an expense when delivered. Stock is not valued in money. These are management accounts: have an accountant check them before any statutory use.</p>
    </>}

    {tab === 'Tax and audit' && <>
      <h3>Accounting checks</h3>{d.checks.map((c: any) => <div className="card" key={c.check}><span className={`tag ${c.ok ? 'Working' : 'watch'}`}>{c.ok ? 'OK' : 'Check'}</span> {c.check}{c.note && <><br /><small>{c.note}</small></>}</div>)}
      <h3>Tax records</h3><Table head={['Date', 'Narration', 'Party', 'Account', 'Amount']} rows={d.tax.map((x: any) => [x.date, x.memo, x.party, x.account, n(x.amount)])} />
      <p className="hint">GST and TDS are worked out from the percentages typed on each voucher. No tax law is applied or assumed.</p>
    </>}

    {tab === 'Add entry' && <>
      {canWrite && <>
        <label>Type of entry<select value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([a, b]) => <option key={a} value={a}>{t(b)}</option>)}</select></label>
        <Form key={kind} fields={[{ k: 'date', label: 'Date', type: 'date', value: today() }, { k: 'category', label: 'Category', options: d.accounts.filter(FITS[kind]).map((a: any) => a.name) }, { k: 'amount', label: kind === 'expense' || kind === 'income' ? 'Amount before tax (Rs)' : 'Amount (Rs)', type: 'number' }, { k: 'party', label: 'Party', optional: true },
          ...(kind === 'expense' || kind === 'income' ? [{ k: 'paid', label: 'Paid or to be paid', options: [['now', 'Paid now'], ['later', 'On credit']] as [string, string][] }, { k: 'gstPct', label: 'GST %', type: 'number' as const, optional: true }, { k: 'tdsPct', label: 'TDS %', type: 'number' as const, optional: true }] : []),
          { k: 'via', label: 'Cash or bank', options: [['cash', 'Cash'], ['bank', 'Bank']] }, { k: 'projectId', label: 'Project', options: [['', 'None'], ...d.projects.map((p: any) => [p.id, p.name])] as [string, string][] }, { k: 'memo', label: 'Narration', optional: true }]}
          onSubmit={(v) => act(async () => { await api('/accounts/voucher', { ...v, kind, requestId }); setRequestId(crypto.randomUUID()); reload(); })} />
        {user.role === 'owner' && <Add title="Lock a period"><p className="hint">{d.lockedUpto ? `Locked up to ${d.lockedUpto}` : 'No period is locked.'}</p><Form button="Lock up to date" fields={[{ k: 'upto', label: 'No new entries on or before', type: 'date' }]} onSubmit={(v) => post('/accounts/lock', v)} /></Add>}
        <Add title="Add an income or expense category"><Form fields={[{ k: 'name', label: 'Category name' }, { k: 'type', label: 'Type', options: ['expense', 'income', 'asset', 'liability', 'equity'] }]} onSubmit={(v) => post('/accounts/category', v)} /></Add>
      </>}
      {!canWrite && <p className="hint">Only the owner or accountant can add entries. Set budgets under Budget.</p>}
    </>}
  </>;
}
