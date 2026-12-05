// The Measurement Book screen.
import { api, useData, useAct, useApp, Form, Table, Add, today } from './ui.tsx';
import { ProjectPicker } from './construction.tsx';

const n = (v: number) => v.toLocaleString('en-IN');
export const Measure = () => <ProjectPicker>{(pid) => <Book pid={pid} />}</ProjectPicker>;

function Book({ pid }: { pid: string }) {
  const { t, user } = useApp(); const act = useAct(); const [d, reload] = useData<any>(`/measure/${pid}`);
  if (!d) return <p data-loading>Loading…</p>;
  const run = (path: string, body: object, done: string) => act(async () => { await api(path, body); reload(); }, done);
  if (!d.items.length) return <p>{t('Add BOQ items first. Measurements are recorded against them.')}</p>;
  return <>
    <p className="hint">{t('A running bill can be certified only up to the value of approved measurements. The person who measured cannot check or approve.')}</p>
    <div className="card"><div className="pair"><span>{t('Value of approved measurements')}</span><b>₹{n(d.measuredValue)}</b></div></div>
    <Table head={['BOQ item', 'Unit', 'BOQ qty', 'Variation', 'Approved', 'Waiting', 'Remaining', 'Value']} rows={d.items.map((i: any) => [i.item, i.unit, n(i.boqQty), n(i.extra), n(i.approved), n(i.waiting), n(i.remaining), n(i.value)])} />
    {['owner', 'manager', 'engineer', 'supervisor'].includes(user.role) && <Add title="Record a measurement"><Form button="Record" fields={[{ k: 'boqId', label: 'BOQ item', options: d.items.map((i: any) => [i.id, `${i.item} (${i.unit})`]) }, { k: 'location', label: 'Location' }, { k: 'date', label: 'Date', type: 'date', value: today() },
      { k: 'nos', label: 'Number of', type: 'number', optional: true }, { k: 'length', label: 'Length', type: 'number', optional: true }, { k: 'breadth', label: 'Breadth', type: 'number', optional: true }, { k: 'height', label: 'Height or depth', type: 'number', optional: true }, { k: 'qty', label: 'Or quantity directly', type: 'number', optional: true },
      { k: 'evidence', label: 'Evidence (photo reference, sketch, joint record)', optional: true }, { k: 'variationId', label: 'Approved change order, if above BOQ', options: [['', 'None'], ...d.variations.map((v: any) => [v.id, v.title] as [string, string])], optional: true }, { k: 'extraQty', label: 'Extra quantity the change order allows', type: 'number', optional: true }]}
      onSubmit={(v) => run(`/measure/${pid}`, v, 'Measurement recorded')} /></Add>}
    <h3>{t('Entries')}</h3>
    {!d.entries.length && <p className="hint">{t('No measurement yet.')}</p>}
    {d.entries.map((e: any) => <div className="card" key={e.id}><b>{e.item}</b> <span className={`tag ${e.status === 'approved' ? 'good' : 'watch'}`}>{e.status}</span><br />
      <small>{e.date} · {e.location} · {[e.nos, e.length, e.breadth, e.height].filter((x) => x !== null).join(' × ')} = {n(e.qty)} {e.unit} · previous {n(e.previous)}, cumulative {n(e.cumulative)}<br />Measured by {e.officer}{e.reviewer && ` · checked by ${e.reviewer}`}{e.approver && ` · approved by ${e.approver}`}{e.evidence && ` · evidence: ${e.evidence}`}</small>
      {e.officerId !== user.id && <div className="row">
        {e.status === 'recorded' && ['owner', 'manager', 'engineer'].includes(user.role) && <button className="small" onClick={() => run('/measure-step', { id: e.id, to: 'checked' }, 'Checked')}>{t('Mark checked')}</button>}
        {e.status === 'checked' && ['owner', 'manager'].includes(user.role) && <button className="small" onClick={() => run('/measure-step', { id: e.id, to: 'approved' }, 'Approved')}>{t('Approve')}</button>}
        {['recorded', 'checked'].includes(e.status) && ['owner', 'manager', 'engineer'].includes(user.role) && <button className="alt small" onClick={() => run('/measure-step', { id: e.id, to: 'rejected' }, 'Rejected')}>{t('Reject')}</button>}
      </div>}</div>)}
  </>;
}
