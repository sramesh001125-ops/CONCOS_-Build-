// Supplier desk, supplier directory, and client or consultant access.
import { api, useData, useAct, useApp, Form, Add, Table, today } from './ui.tsx';
import { ProjectPicker } from './construction.tsx';

const n = (v: number) => v.toLocaleString('en-IN');

export function SupplierDesk() {
  const { t } = useApp(); const act = useAct();
  const [p, reP] = useData<any>('/supplier/profile'); const [inbox, reI] = useData<any[]>('/supplier/inbox');
  if (p === undefined) return <p data-loading>Loading…</p>;
  const run = (path: string, body: object, done = 'Saved') => act(async () => { await api(path, body); reP(); reI(); }, done);
  return <>
    <p className="hint">{t('Your business details are as you state them. BuildCOSE does not verify them.')}</p>
    <Add title={p ? 'Change business details' : 'Add your business details'}><Form key={p?.business ?? 'new'} button="Save" fields={[{ k: 'business', label: 'Business name', value: p?.business }, { k: 'categories', label: 'What you supply or hire out', value: p?.categories }, { k: 'area', label: 'Area served', value: p?.area }]} onSubmit={(v) => run('/supplier/profile', v)} /></Add>
    {p && <><h3>{t('My catalogue')}</h3>
      {p.items.map((i: any, k: number) => <div className="pair" key={k}><span>{i.name} · ₹{n(i.rate)} per {i.unit}{i.kind === 'rental' && ' · for hire'}</span><button className="alt small" onClick={() => run('/supplier/item', { remove: k }, 'Removed')}>{t('Remove')}</button></div>)}
      <Add title="Add an item"><Form button="Add" fields={[{ k: 'name', label: 'Item' }, { k: 'unit', label: 'Unit' }, { k: 'rate', label: 'Rate (Rs)', type: 'number' }, { k: 'kind', label: 'Sale or hire', options: [['sale', 'For sale'], ['rental', 'For hire']] }]} onSubmit={(v) => run('/supplier/item', v)} /></Add></>}
    <h3>{t('Enquiries and orders')}</h3>
    {!inbox?.length && <p className="hint">{t('No enquiry yet.')}</p>}
    {inbox?.map((e) => <div className="card" key={e.id}><b>{e.title}</b> · {e.company}<br /><small>{e.details}<br />Reply by {e.due}</small>
      {e.quote && <p>{t('Your quotation')}: ₹{n(e.quote.amount)} · {e.quote.leadDays} days · valid till {e.quote.validTill}</p>}
      {!e.orders.length && e.due >= today() && <Add title={e.quote ? 'Send a revised quotation' : 'Send a quotation'}><Form button="Send quotation" fields={[{ k: 'amount', label: 'Amount (Rs)', type: 'number' }, { k: 'leadDays', label: 'Delivery in days', type: 'number' }, { k: 'validTill', label: 'Valid till', type: 'date' }, { k: 'leftOut', label: 'What is left out', optional: true }, { k: 'leftOutCost', label: 'Cost of that', type: 'number', optional: true }]} onSubmit={(v) => run('/supplier/quote', { ...v, enquiryId: e.id }, 'Quotation sent')} /></Add>}
      {e.orders.map((o: any) => <div key={o.id}><p><span className="tag good">Order {o.status}</span> ₹{n(o.amount)} · due {o.due}{o.supplierNote && ` · ${o.supplierNote}`}</p><Add title="Send a delivery note"><Form button="Send" fields={[{ k: 'note', label: 'Dispatch or delivery note' }]} onSubmit={(v) => run('/supplier/dispatch', { ...v, poId: o.id }, 'Sent')} /></Add></div>)}</div>)}
  </>;
}

export const Suppliers = () => <ProjectPicker>{(pid) => <Directory pid={pid} />}</ProjectPicker>;
function Directory({ pid }: { pid: string }) {
  const { t } = useApp(); const act = useAct();
  const [list] = useData<any[]>('/suppliers'); const [sent, reload] = useData<any[]>('/supplier/sent');
  return <>
    <p className="hint">{t('Suppliers who registered themselves. They are not verified; complete your own vendor pre-qualification before ordering.')}</p>
    {!list?.length && <p>{t('No supplier has registered yet.')}</p>}
    {list?.map((s) => <div className="card" key={s.id}><b>{s.business}</b> · {s.area}<br /><small>{s.categories}</small>
      {s.items.slice(0, 8).map((i: any, k: number) => <div className="pair" key={k}><span>{i.name}{i.kind === 'rental' && ' (hire)'}</span><span>₹{n(i.rate)}/{i.unit}</span></div>)}
      <Add title="Send an enquiry"><Form button="Send enquiry" fields={[{ k: 'title', label: 'Enquiry name' }, { k: 'details', label: 'Items, quantities and delivery place', type: 'area' }, { k: 'due', label: 'Reply by', type: 'date' }]} onSubmit={(v) => act(async () => { await api('/supplier/enquiry', { ...v, supplierId: s.id, projectId: pid }); reload(); }, 'Enquiry sent')} /></Add></div>)}
    <h3>{t('Enquiries sent')}</h3><Table head={['Supplier', 'Enquiry', 'Reply by', 'Quoted']} rows={(sent ?? []).map((e) => [e.supplier, e.title, e.due, e.quoted ? 'yes' : 'not yet'])} />
  </>;
}

export const Access = () => <ProjectPicker>{(pid) => <Grants pid={pid} />}</ProjectPicker>;
function Grants({ pid }: { pid: string }) {
  const { t, user } = useApp(); const act = useAct(); const [list, reload] = useData<any[]>('/portal/grants');
  const run = (path: string, body: object, done: string) => act(async () => { await api(path, body); reload(); }, done);
  return <>
    <p className="hint">{t('A client sees progress, daily reports, certified bills and approved changes. A consultant sees progress, drawings and queries. Neither sees costs, wages or vendors.')}</p>
    {user.role === 'owner' && <Form button="Give access to this project" fields={[{ k: 'phone', label: 'Their registered mobile number' }]} onSubmit={(v) => run('/portal/grant', { ...v, projectId: pid }, 'Access given')} />}
    {list?.filter((g) => g.projectId === pid).map((g) => <div className="card" key={g.id}><b>{g.name}</b> <span className="tag">{g.kind}</span>{g.remarks.map((m: any, i: number) => <p key={i}><small>{m.at.slice(0, 10)}</small> {m.text}</p>)}
      {user.role === 'owner' && <button className="alt small" onClick={() => run('/portal/revoke', { id: g.id }, 'Access withdrawn')}>{t('Withdraw access')}</button>}</div>)}
  </>;
}

export function Portal() {
  const { t } = useApp(); const act = useAct(); const [list, reload] = useData<any[]>('/portal/mine');
  if (!list) return <p data-loading>Loading…</p>;
  const run = (path: string, body: object, done: string) => act(async () => { await api(path, body); reload(); }, done);
  if (!list.length) return <p>{t('No project has been shared with you yet. Give the company the mobile number you registered with.')}</p>;
  return <>{list.map((p) => <div key={p.grantId}><h3>{p.project} · {p.company}</h3><p className="hint">{p.site} · {p.start} to {p.end}</p>
    <Table head={['Activity', 'Start', 'Finish', 'Progress %']} rows={p.tasks.map((x: any) => [x.name, x.start, x.end, x.progress])} />
    {p.reports && <><b>{t('Daily reports')}</b>{p.reports.map((d: any) => <p key={d.date + d.note}><small>{d.date}</small> {d.note}</p>)}
      <div className="grid">{p.photos.map((x: any, i: number) => <figure className="photo" key={i}><img src={x.data} alt={x.caption} /><figcaption><small>{x.date} · {x.caption}</small></figcaption></figure>)}</div>
      <b>{t('Certified bills')}</b><Table head={['Bill', 'Work to date', 'Net']} rows={p.bills.map((b: any) => [b.number, n(b.workToDate), n(b.net)])} />
      <b>{t('Approved changes')}</b><Table head={['Change', 'Amount', 'Extra days']} rows={p.changes.map((x: any) => [x.title, n(x.amount), x.days])} /></>}
    {p.drawings && <><b>{t('Drawings')}</b><Table head={['Number', 'Title', 'Revision', 'Discipline']} rows={p.drawings.map((d: any) => [d.number, d.name, d.revision, d.discipline])} />
      <b>{t('Queries')}</b>{p.rfis.map((x: any) => <div className="card" key={x.id}><b>{x.subject}</b> <span className="tag">{x.status}</span><p>{x.detail}</p>{x.suggested && <p className="hint">{x.suggested}</p>}<Form button="Send reply" fields={[{ k: 'answer', label: 'Your reply', type: 'area' }]} onSubmit={(v) => run('/portal/rfi', { ...v, grantId: p.grantId, rfiId: x.id }, 'Reply sent')} /></div>)}</>}
    {p.remarks.map((m: any, i: number) => <p key={i}><small>{m.at.slice(0, 10)}</small> {m.text}</p>)}
    <Add title="Send a remark to the company"><Form button="Send" fields={[{ k: 'text', label: 'Remark' }]} onSubmit={(v) => run('/portal/remark', { ...v, grantId: p.grantId }, 'Sent')} /></Add>
  </div>)}</>;
}
