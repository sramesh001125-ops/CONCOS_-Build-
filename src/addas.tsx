// Labour Addas and a worker's daily availability.
import { api, useData, useAct, useApp, Form, Add, today } from './ui.tsx';
import { DAY_STATUS, DAY_LABEL } from '../shared/exchange.ts';

const LABEL: Record<string, string> = { verified: 'Verified', 'user-reported': 'User-reported, not verified', demonstration: 'Fictional demonstration place' };
export const addaOptions = (list: any[] | undefined): [string, string][] => [['', 'None'], ...(list ?? []).map((a) => [a.id, `${a.name}, ${a.city}`] as [string, string])];
export const useAddas = () => useData<any>('/addas');

export function DayBox() {
  const { t } = useApp(); const act = useAct();
  const [p, reload] = useData<any>('/rozgar/profile'); const [addas] = useAddas();
  if (!p) return null;
  const d = p.day;
  return <div className="card"><b>{t('My availability today')}</b><br />
    <small className="hint">{d ? `${t(DAY_LABEL[d.status])} · ${d.from} to ${d.until}${d.hours ? ` · ${d.hours}` : ''} · expires ${new Date(d.expiresAt).toLocaleString('en-IN')}` : t('Nothing declared, or it has expired. Employers searching by date will not see you.')}{p.lastAvailabilityUpdate && ` · updated ${new Date(p.lastAvailabilityUpdate).toLocaleString('en-IN')}`}</small>
    <Add title="Update availability"><Form button="Declare" fields={[{ k: 'status', label: 'I am', options: DAY_STATUS.map((s) => [s, DAY_LABEL[s]] as [string, string]) }, { k: 'from', label: 'From date (only for "from a date")', type: 'date', optional: true, value: today() }, { k: 'hours', label: 'Preferred hours', optional: true }, { k: 'rate', label: 'Expected daily wage (Rs)', type: 'number', value: p.rate }, { k: 'addaId', label: 'Check in at a Labour Adda', options: addaOptions(addas?.addas), optional: true }]}
      onSubmit={(v) => act(async () => { await api('/rozgar/day', v); reload(); }, 'Availability saved')} /></Add></div>;
}

export function Addas() {
  const { t, user } = useApp(); const act = useAct(); const [d, reload] = useAddas();
  if (!d) return <p data-loading>Loading…</p>;
  const run = (path: string, body: object, done: string) => act(async () => { await api(path, body); reload(); }, done);
  return <>
    <p className="hint">{t('A Labour Adda is a place where workers gather for work. Listing one here does not verify that it exists.')}</p>
    {!d.addas.length && <p>{t('No adda listed yet.')}</p>}
    {d.addas.map((a: any) => <div className="card" key={a.id}><b>{a.name}</b> <span className={`tag ${a.status === 'verified' ? 'good' : 'watch'}`}>{t(LABEL[a.status])}</span><br />
      <small>{a.addaNo} · {[a.locality, a.city, a.district, a.state, a.country].filter(Boolean).join(', ')}{a.landmark && ` · near ${a.landmark}`}{a.lat !== null && ` · ${a.lat}, ${a.lon}`}<br />{a.hours}{a.categories && ` · ${a.categories}`}{a.coordinator && ` · coordinator: ${a.coordinator}`}</small>
      <div className="pair"><span>{a.availableToday} {t('checked in and available today')} · {a.members} {t('use this adda')}</span><span>{a.openWork} {t('open requirement(s) nearby')}</span></div>
      <div className="row">{['owner', 'manager', 'supervisor', 'hirer', 'mastri'].includes(user.role) && <a className="button alt small" href="#/search">{t('Find workers')}</a>}
        {d.admin && a.status !== 'demonstration' && <button className="alt small" onClick={() => run('/addas/verify', { id: a.id, verified: a.status !== 'verified' }, 'Saved')}>{t(a.status === 'verified' ? 'Remove verification' : 'Mark verified')}</button>}</div></div>)}
    {['owner', 'manager', 'supervisor', 'hirer', 'mastri'].includes(user.role) && <Add title="List a Labour Adda"><Form button="Add as user-reported" fields={[{ k: 'name', label: 'Adda name' }, { k: 'country', label: 'Country', value: 'India' }, { k: 'state', label: 'State' }, { k: 'district', label: 'District' }, { k: 'city', label: 'City' }, { k: 'locality', label: 'Locality' }, { k: 'landmark', label: 'Landmark', optional: true }, { k: 'lat', label: 'Latitude', type: 'number', optional: true }, { k: 'lon', label: 'Longitude', type: 'number', optional: true }, { k: 'hours', label: 'Usual gathering hours', optional: true }, { k: 'categories', label: 'Kinds of workers', optional: true }, { k: 'coordinator', label: 'Coordinator name (no phone number)', optional: true }]}
      onSubmit={(v) => run('/addas', v, 'Listed as user-reported')} /></Add>}
  </>;
}
