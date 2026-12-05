// Wage payments: preference, instructions, references, batches and acknowledgement. No money moves from here.
import { useState } from 'react';
import { api, useData, useAct, useApp, Form, Table, Add, today } from './ui.tsx';
import { PAY_NOTICE, PAY_STATUS } from '../shared/payments.ts';

const n = (v: number) => v.toLocaleString('en-IN');
const HOW: [string, string][] = [['upi', 'UPI'], ['bank', 'Bank transfer'], ['cash', 'Cash (say why)'], ['other', 'Other (say why)']];
export const Notice = () => <div className="card"><span className="tag watch">Not live</span> <small>{PAY_NOTICE}</small></div>;

/** Show who to pay, then record what was actually done. */
export function PayBox({ target, amount, onRecord }: { target: { workerId?: string; bookingId?: string }; amount?: number; onRecord: (v: Record<string, any>) => Promise<unknown> }) {
  const { t } = useApp(); const act = useAct();
  const [ins, setIns] = useState<any>(null);
  return <div className="card">
    <button type="button" className="alt small" onClick={() => act(async () => setIns(await api('/pay/instruct', { ...target })), 'Instruction prepared. Nothing has been paid.')}>{t('Show payment instruction')}</button>
    {ins && <div>
      <p><b>{ins.beneficiary}</b> · ₹{n(ins.amount)}<br />
        {ins.upiId && <>UPI ID: <span translate="no">{ins.upiId}</span><br /><a className="button alt small" href={ins.upiLink}>{t('Open UPI app')}</a><br /></>}
        {ins.bank && <span translate="no">{ins.bank.holder} · {ins.bank.bank} · A/c {ins.bank.account} · IFSC {ins.bank.ifsc}</span>}
        {ins.message && <small className="hint">{ins.message}</small>}</p>
      <p className="hint">{t(ins.status)} {t('Opening a UPI app is not a payment.')}</p>
    </div>}
    <Form button="Record payment made" fields={[{ k: 'amount', label: 'Amount (Rs)', type: 'number', value: amount }, { k: 'method', label: 'How it was paid', options: HOW }, { k: 'reference', label: 'Transaction reference', optional: true }, { k: 'note', label: 'Evidence or reason', optional: true }]} onSubmit={onRecord} />
  </div>;
}

export function WagePayments() {
  const { t, user } = useApp(); const act = useAct();
  const [wages, rw] = useData<any[]>('/wages'); const [records, rr] = useData<any[]>('/pay/records'); const [batches, rb] = useData<any[]>('/pay/batches');
  const [worker, setWorker] = useState(''); const [requestId, setRequestId] = useState(() => crypto.randomUUID()); const [why, setWhy] = useState('');
  const payer = ['owner', 'accountant'].includes(user.role);
  const refresh = () => { rw(); rr(); rb(); };
  const run = (path: string, body: object, done = 'Saved') => act(async () => { await api(path, body); refresh(); setRequestId(crypto.randomUUID()); }, done);
  const due = (wages ?? []).filter((w) => w.due > 0);
  const sheet = (id: string) => act(async () => {
    const { csv } = await api(`/pay/batch/${id}/sheet`);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `wage-batch-${today()}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }, 'Sheet downloaded');
  return <>
    <Notice />
    <h3>{t('Outstanding approved wages')}</h3>
    <Table head={['Worker', 'Approved', 'Paid', 'Due']} rows={(wages ?? []).map((w) => [w.name, n(w.approved), n(w.paid), <b>{n(w.due)}</b>])} />
    {payer && !!due.length && <>
      <label>{t('Pay one worker')}<select value={worker} onChange={(e) => setWorker(e.target.value)}><option value="">{t('Choose')}</option>{due.map((w) => <option key={w.workerId} value={w.workerId}>{w.name} · ₹{n(w.due)}</option>)}</select></label>
      {worker && <PayBox key={worker} target={{ workerId: worker }} amount={due.find((w) => w.workerId === worker)?.due} onRecord={(v) => act(async () => { await api('/payments', { ...v, workerId: worker, requestId }); setRequestId(crypto.randomUUID()); setWorker(''); refresh(); }, 'Payment recorded')} />}
      <button className="alt" onClick={() => run('/pay/batch', { requestId }, 'Batch prepared. It needs approval.')}>{t('Prepare batch for all dues')}</button>
    </>}
    <h3>{t('Wage batches')}</h3>
    {!batches?.length && <p className="hint">{t('No batches yet.')}</p>}
    {batches?.map((x) => <div className="card" key={x.id}><b>₹{n(x.total)}</b> · {x.items.length} workers <span className="tag">{x.status}</span><br /><small>Prepared by {x.makerName}{x.approvedBy && ` · approved by ${x.approvedBy}${x.selfApproved ? ' (no second approver available)' : ''}`} · recorded ₹{n(x.recorded)}</small>
      {x.items.map((i: any) => <div key={i.workerId}><div className="pair"><span>{i.name} · ₹{n(i.amount)}</span><span className="tag">{i.state}{i.reference ? ` ${i.reference}` : ''}</span></div>
        {payer && x.status === 'approved' && i.state !== 'recorded' && <Add title="Record this transfer"><Form fields={[{ k: 'method', label: 'How it was paid', options: HOW }, { k: 'reference', label: 'Transaction reference', optional: true }, { k: 'note', label: 'Evidence or reason', optional: true }, { k: 'failed', label: 'The transfer failed', type: 'check' }]} onSubmit={(v) => run('/pay/batch/record', { ...v, id: x.id, workerId: i.workerId })} /></Add>}</div>)}
      <div className="row">{x.status === 'prepared' && ['owner', 'manager'].includes(user.role) && <button onClick={() => run('/pay/batch/approve', { id: x.id }, 'Approved')}>{t('Approve batch')}</button>}
        {x.status === 'approved' && payer && <button className="alt" onClick={() => sheet(x.id)}>{t('Download payment sheet')}</button>}</div></div>)}
    <h3>{t('Payment records')}</h3>
    <Table head={['Date', 'Worker', 'Amount', 'Method', 'Reference', 'Status', '']} rows={(records ?? []).map((p) => [p.at.slice(0, 10), p.worker, n(p.amount), p.method, p.reference || p.note || '-', <>{t(PAY_STATUS[p.status])}{p.reply && <><br /><small>{p.reply}</small></>}</>,
      payer && p.status !== 'failed' ? <button className="alt small" disabled={!why.trim()} onClick={() => run('/pay/failed', { id: p.id, note: why }, 'Marked as failed. The wage is due again.')}>{t('Mark failed')}</button> : null])} />
    {payer && !!records?.length && <label>{t('Reason, before marking a payment as failed')}<input value={why} onChange={(e) => setWhy(e.target.value)} /></label>}
  </>;
}

export function MyPayments() {
  const { t } = useApp(); const act = useAct();
  const [p, rp] = useData<any>('/pay/prefs'); const [mine, rm] = useData<any[]>('/pay/mine');
  const [method, setMethod] = useState('upi'); const [wrong, setWrong] = useState('');
  const ack = (paymentId: string, received: boolean) => act(async () => { await api('/pay/ack', { paymentId, received, note: wrong }); setWrong(''); rm(); }, received ? 'Thank you. Marked as received.' : 'Your dispute is recorded');
  if (!p) return <p data-loading>Loading…</p>;
  return <>
    <Notice />
    <h3>{t('How I want to be paid')}</h3>
    <div className="card">{p.set ? <p translate="no">{p.method.toUpperCase()} {p.upiId}{p.holder && `${p.holder} · ${p.bank} · ${p.account} · ${p.ifsc}`}</p> : <p>{t('Not set yet.')}</p>}
      <p className="hint">{t('Never enter a UPI PIN, banking password or OTP anywhere in this app.')} {t('Details are not verified with any bank.')} {t(p.encrypted ? 'Stored encrypted.' : 'This demonstration stores them without encryption, so use made-up details.')}</p></div>
    <label>{t('Preferred method')}<select value={method} onChange={(e) => setMethod(e.target.value)}><option value="upi">UPI</option><option value="bank">{t('Bank transfer')}</option><option value="assisted">{t('I need assisted payment')}</option></select></label>
    <Form key={method} fields={method === 'upi' ? [{ k: 'upiId', label: 'UPI ID' }] : method === 'bank' ? [{ k: 'holder', label: 'Account holder name' }, { k: 'bank', label: 'Bank name' }, { k: 'account', label: 'Account number' }, { k: 'ifsc', label: 'IFSC' }] : []}
      onSubmit={(v) => act(async () => { await api('/pay/prefs', { ...v, method }); rp(); })} />
    <h3>{t('Wage payments to me')}</h3>
    {!mine?.length && <p className="hint">{t('No payment recorded yet.')}</p>}
    {mine?.map((x) => <div className="card" key={x.id}><b>₹{n(x.amount)}</b> · {x.employer} <span className="tag">{t(PAY_STATUS[x.status])}</span><br /><small>{x.at.slice(0, 10)} · {x.method} {x.reference}</small>
      {['recorded', 'disputed'].includes(x.status) && <><div className="row"><button onClick={() => ack(x.id, true)}>{t('I received it')}</button><button className="alt" disabled={!wrong.trim()} onClick={() => ack(x.id, false)}>{t('Not received or wrong')}</button></div><label>{t('If something is wrong, say what')}<input value={wrong} onChange={(e) => setWrong(e.target.value)} /></label></>}</div>)}
  </>;
}
