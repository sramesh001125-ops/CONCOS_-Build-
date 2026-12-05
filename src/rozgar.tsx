import { useState } from 'react';
import { Mic } from 'lucide-react';
import { api, useData, useAct, useApp, listen, Form, Table, today, type Field } from './ui.tsx';
import { SKILLS, JOB_TYPES } from '../shared/catalog.ts';

export const profileFields: Field[] = [{ k: 'skill', label: 'Skill', options: SKILLS }, { k: 'area', label: 'Work area' }, { k: 'rate', label: 'Daily rate (Rs)', type: 'number' }, { k: 'experience', label: 'Years of experience', type: 'number', optional: true }, { k: 'adult', label: 'I am 18 or older', type: 'check' }, { k: 'consent', label: 'I agree that hirers may see my work profile', type: 'check' }];
export const withSkills = (v: any) => ({ ...v, skills: v.skill ? [v.skill] : [] });

const matches = (q: string, ...parts: unknown[]) => q.trim().toLowerCase().split(/\s+/).every((w) => parts.join(' ').toLowerCase().includes(w));
const useSaved = (kind: 'job' | 'worker') => {
  const [list, reload] = useData<any[]>('/rozgar/saved'); const act = useAct();
  const has = (ref: string) => !!list?.some((x) => x.kind === kind && x.ref === ref);
  return { has, toggle: (ref: string) => act(async () => { await api('/rozgar/saved', { kind, ref, on: !has(ref) }); reload(); }, has(ref) ? 'Removed' : 'Saved') };
};
function Search({ value, onChange, hint }: { value: string; onChange: (s: string) => void; hint: string }) {
  const { t, lang, say } = useApp();
  return <div className="finder"><input type="search" aria-label={t(hint)} placeholder={t(hint)} value={value} onChange={(e) => onChange(e.target.value)} />
    <button type="button" className="alt icon" aria-label={t('Voice')} onClick={() => listen(lang, onChange, say)}><Mic size={18} /></button></div>;
}

export function FindWork() {
  const { t, user } = useApp(); const act = useAct(); const [jobs] = useData<any[]>('/rozgar/jobs'); const [team] = useData<any[]>(user.role === 'mastri' ? '/rozgar/team' : null);
  const [who, setWho] = useState(''); const [q, setQ] = useState(''); const [skill, setSkill] = useState(''); const [wage, setWage] = useState(''); const [type, setType] = useState(''); const [from, setFrom] = useState(''); const [only, setOnly] = useState(false);
  const saved = useSaved('job');
  const shown = (jobs ?? []).filter((j) => !j.mine && matches(q, j.title, j.skill, j.area, j.employer, j.details) && (!skill || j.skill === skill) && (!wage || j.rate >= Number(wage)) && (!type || j.type === type) && (!from || j.date >= from) && (!only || saved.has(j.id)));
  return <>
    {user.profile && <p><button className="alt" onClick={() => act(() => api('/rozgar/availability', { available: true }), 'You are shown as available')}>{t('I am available')}</button> <button className="alt" onClick={() => act(() => api('/rozgar/availability', { available: false }), 'You are hidden from search')}>{t('Not available')}</button></p>}
    {user.role === 'mastri' && <label>Apply for<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Myself</option>{team?.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}
    <Search value={q} onChange={setQ} hint="Search jobs, skills, areas or companies" />
    <div className="filters">
      <label>{t('Skill')}<select value={skill} onChange={(e) => setSkill(e.target.value)}><option value="">All</option>{SKILLS.map((s) => <option key={s}>{s}</option>)}</select></label>
      <label>{t('Minimum wage (Rs/day)')}<input type="number" min="0" value={wage} onChange={(e) => setWage(e.target.value)} /></label>
      <label>{t('Job type')}<select value={type} onChange={(e) => setType(e.target.value)}><option value="">All</option>{JOB_TYPES.map((s) => <option key={s}>{s}</option>)}</select></label>
      <label>{t('Starting from')}<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
    </div>
    <label className="check"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> {t('Saved only')}</label>
    <h3>{t('Open opportunities')}</h3>
    {!shown.length && <p>{t('No open work right now.')}</p>}
    {shown.map((j) => <div className="card offer" key={j.id}><h3>{j.title}</h3>
      <p>{j.employer}<br /><small>{t(j.skill)} · {j.area} · {j.type} · {j.date} · {j.days} day(s)</small></p>
      <div className="pair"><b className="ok">₹{j.rate}/day</b><span>{Math.max(0, j.positions - j.filled)} of {j.positions} places open</span></div>
      {j.details && <p>{j.details}</p>}
      <div className="row"><button onClick={() => act(() => api('/rozgar/apply', { jobId: j.id, workerId: who || undefined }), 'Applied')}>{t('Apply now')}</button>
        <button className="alt" aria-pressed={saved.has(j.id)} onClick={() => saved.toggle(j.id)}>{t(saved.has(j.id) ? 'Remove saved' : 'Save job')}</button></div></div>)}
  </>;
}

export function PostWork() {
  const { user } = useApp(); const act = useAct(); const [jobs, reload] = useData<any[]>('/rozgar/jobs'); const [projects] = useData<any[]>(user.org ? '/projects' : null);
  const [match, setMatch] = useState<any>(null);
  return <>
    <Form button="Post work" fields={[{ k: 'title', label: 'Work needed' }, { k: 'details', label: 'Details', type: 'area', optional: true }, { k: 'type', label: 'Type', options: JOB_TYPES }, { k: 'skill', label: 'Skill', options: SKILLS }, { k: 'area', label: 'Work area' }, { k: 'rate', label: 'Daily rate (Rs)', type: 'number' }, { k: 'date', label: 'Start date', type: 'date', value: today() }, { k: 'days', label: 'Days', type: 'number', value: 1 }, { k: 'positions', label: 'Workers needed', type: 'number', value: 1 },
      ...(projects?.length ? [{ k: 'projectId', label: 'Link to project', options: [['', 'None'], ...projects.map((p) => [p.id, p.name])] } as Field] : [])]}
      onSubmit={(v) => act(async () => { await api('/rozgar/jobs', v); reload(); }, 'Posted')} />
    {jobs?.filter((j) => j.mine).map((j) => <div className="card" key={j.id}><h3>{j.title}</h3><p>{j.date} · Rs {j.rate} · {j.filled}/{j.positions} filled</p>
      <button className="alt" onClick={() => act(async () => setMatch({ job: j, ...(await api(`/rozgar/match/${j.id}`)) }), 'Suggestions ready')}>Suggest workers</button>
      {match?.job.id === j.id && <>{!match.matches.length && <p>No matching worker yet.</p>}{match.matches.map((m: any) => <div className="card" key={m.id}><b>{m.worker.name}</b> · Rs {m.worker.rate} · {m.worker.area}<br /><small>{m.reasons.join(' · ')}</small><br />
        <button onClick={() => act(() => api('/rozgar/request', { jobId: j.id, workerId: m.id }), 'Request sent')}>Send request</button></div>)}</>}
    </div>)}
  </>;
}

const TABS = ['Individuals', 'Mastris', 'Teams'];
export function FindWorkers() {
  const [workers] = useData<any[]>('/rozgar/workers'); const [jobs] = useData<any[]>('/rozgar/jobs'); const act = useAct(); const { t } = useApp();
  const [tab, setTab] = useState('Individuals'); const [q, setQ] = useState(''); const [skill, setSkill] = useState(''); const [wage, setWage] = useState(''); const [years, setYears] = useState(''); const [only, setOnly] = useState(false);
  const [invite, setInvite] = useState(''); const saved = useSaved('worker');
  const mine = jobs?.filter((j) => j.mine) ?? [];
  const inTab = (w: any) => (tab === 'Individuals' ? w.role === 'worker' : tab === 'Mastris' ? w.role === 'mastri' : w.role === 'mastri' && w.team > 0);
  const shown = (workers ?? []).filter((w) => inTab(w) && matches(q, w.name, w.skills.join(' '), w.area) && (!skill || w.skills.includes(skill)) && (!wage || w.rate <= Number(wage)) && (!years || (w.experience ?? 0) >= Number(years)) && (!only || saved.has(w.id)));
  return <>
    <p className="hint">{t('Registered workers who are available now. No job posting is needed to browse.')}</p>
    <Search value={q} onChange={setQ} hint="Search by name, skill or area" />
    <div className="row" role="tablist">{TABS.map((x) => <button key={x} role="tab" aria-selected={tab === x} className={tab === x ? '' : 'alt'} onClick={() => setTab(x)}>{t(x)}</button>)}</div>
    <div className="filters">
      <label>{t('Skill')}<select value={skill} onChange={(e) => setSkill(e.target.value)}><option value="">All</option>{SKILLS.map((s) => <option key={s}>{s}</option>)}</select></label>
      <label>{t('Highest wage (Rs/day)')}<input type="number" min="0" value={wage} onChange={(e) => setWage(e.target.value)} /></label>
      <label>{t('Years of experience, at least')}<input type="number" min="0" value={years} onChange={(e) => setYears(e.target.value)} /></label>
    </div>
    <label className="check"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> {t('Shortlisted only')}</label>
    {!shown.length && <p>{t('No matching worker yet.')}</p>}
    {shown.map((w) => <div className="card offer" key={w.id}><h3>{w.name}</h3>
      <p>{w.skills.map(t).join(', ')} · {w.experience ?? 0} years experience{w.team > 0 && ` · team of ${w.team + 1}`}<br /><small>{w.area} · {w.passport.days} days of work recorded here{w.passport.rating ? ` · rating ${w.passport.rating}` : ''}</small></p>
      <div className="pair"><span className="ok">{t('Available')}</span><b>₹{w.rate}/day</b></div>
      <div className="row"><button onClick={() => setInvite(invite === w.id ? '' : w.id)}>{t('Invite to work')}</button>
        <button className="alt" aria-pressed={saved.has(w.id)} onClick={() => saved.toggle(w.id)}>{t(saved.has(w.id) ? 'Remove from shortlist' : 'Shortlist')}</button></div>
      {invite === w.id && <>
        {mine.length > 0 && <><b>{t('Invite to a job you posted')}</b><div className="row">{mine.map((j) => <button key={j.id} className="alt small" onClick={() => act(async () => { await api('/rozgar/request', { jobId: j.id, workerId: w.id }); setInvite(''); }, 'Request sent')}>{j.title}</button>)}</div></>}
        <b>{t('Or send a work offer with terms')}</b>
        <Form button="Send work offer" fields={[{ k: 'title', label: 'Work needed' }, { k: 'type', label: 'Job type', options: JOB_TYPES }, { k: 'skill', label: 'Skill', options: w.skills }, { k: 'area', label: 'Work area', value: w.area }, { k: 'rate', label: 'Daily rate (Rs)', type: 'number', value: w.rate }, { k: 'date', label: 'Start date', type: 'date', value: today() }, { k: 'days', label: 'Days', type: 'number', value: 1 }, { k: 'details', label: 'Terms of work', type: 'area', optional: true }]}
          onSubmit={(v) => act(async () => { await api('/rozgar/offer', { ...v, workerId: w.id }); setInvite(''); }, 'Work offer sent')} />
      </>}
    </div>)}
    <p><button className="gold" onClick={() => { location.hash = '/labourai'; }}>{t('Ask AI to find my workforce')}</button></p>
  </>;
}

export function Bookings() {
  const { t } = useApp(); const act = useAct(); const [list, reload] = useData<any[]>('/rozgar/bookings');
  const go = (id: string, action: string, extra: object = {}) => act(async () => { await api('/rozgar/action', { bookingId: id, action, ...extra }); reload(); });
  const respond = (id: string, accept: boolean) => act(async () => { await api('/rozgar/respond', { bookingId: id, accept }); reload(); });
  const [asking, setAsking] = useState<{ id: string; q: string; fn: (v: string) => void } | null>(null); const [answer, setAnswer] = useState('');
  const ask = (id: string, q: string, fn: (v: string) => void) => { setAnswer(''); setAsking({ id, q, fn }); };
  return <>{!list?.length && <p>{t('No bookings yet.')}</p>}
    {list?.map((b) => {
      const other = b.side === 'worker' ? b.hirer : b.worker, w = b.side === 'worker';
      const pending = ['applied', 'requested', 'waitlisted'].includes(b.state);
      const myTurn = pending && (b.initiatedBy === 'worker') !== w;
      return <div className="card" key={b.id}><h3>{b.job.title} <span className="tag">{b.state}</span></h3>
        <p>{b.job.date} · Rs {b.job.rate}/day · {b.worker.name} ↔ {b.hirer.name}{b.job.details && <><br />{b.job.details}</>}<br />{other.phone ? `Phone: ${other.phone}` : t('Phone shows after both confirm.')}</p>
        {b.startCode && <p>{t('Start code')}: <b>{b.startCode}</b> (give to the worker on arrival)</p>}
        <div className="row">
          {myTurn && <><button onClick={() => respond(b.id, true)}>{t('Accept')}</button><button className="alt" onClick={() => respond(b.id, false)}>{t('Decline')}</button></>}
          {w && b.state === 'confirmed' && <button onClick={() => ask(b.id, t('Start code'), (v) => go(b.id, 'start', { startCode: v }))}>{t('Start work')}</button>}
          {!w && b.state === 'confirmed' && <button className="alt" onClick={() => go(b.id, 'noshow')}>No-show</button>}
          {!w && b.state === 'started' && <button onClick={() => go(b.id, 'complete')}>Work completed</button>}
          {!w && b.state === 'completed' && <button onClick={() => ask(b.id, 'Amount paid (Rs)', (v) => go(b.id, 'pay', { amount: v }))}>Record payment</button>}
          {w && b.state === 'paid' && <button onClick={() => go(b.id, 'received')}>{t('Money received')} (Rs {b.payment.amount})</button>}
          {['completed', 'paid', 'closed'].includes(b.state) && <button className="alt" onClick={() => ask(b.id, 'Rating 1 to 5', (v) => go(b.id, 'rate', { stars: v }))}>Rate</button>}
          {(pending || b.state === 'confirmed') && <button className="alt" onClick={() => go(b.id, 'cancel')}>{t('Cancel')}</button>}
          <button className="alt" onClick={() => ask(b.id, 'What happened?', (v) => go(b.id, 'complain', { text: v }))}>{t('Complain')}</button>
        </div>
        {asking?.id === b.id && <form className="row" onSubmit={(e) => { e.preventDefault(); if (answer.trim()) { asking!.fn(answer.trim()); setAsking(null); } }}>
          <label>{asking!.q}<input autoFocus required value={answer} onChange={(e) => setAnswer(e.target.value)} /></label>
          <button>OK</button><button type="button" className="alt" aria-label="Close" onClick={() => setAsking(null)}>Close</button></form>}
      </div>;
    })}</>;
}

export function Messages() {
  const act = useAct(); const [list, reload] = useData<any[]>('/rozgar/sms');
  const reply = (code: string, r: string) => act(async () => { await api('/rozgar/sms-reply', { code, reply: r }); reload(); }, 'Reply recorded');
  return <><p className="msg">SMS simulator. No real SMS is sent in this version.</p>
    {list?.map((m) => <div className="card" key={m.id}>{m.text}{m.code && <div className="row"><button onClick={() => reply(m.code, '1')}>Reply 1 (yes)</button><button className="alt" onClick={() => reply(m.code, '2')}>Reply 2 (no)</button></div>}</div>)}</>;
}

export function Assist() {
  const act = useAct(); const { user } = useApp(); const [team, reload] = useData<any[]>(user.role === 'mastri' ? '/rozgar/team' : null);
  return <><p>Register a worker who has no smartphone. Read the consent line aloud and let the worker choose the PIN.</p>
    <Form button="Register" fields={[{ k: 'name', label: 'Name' }, { k: 'phone', label: 'Mobile' }, { k: 'pin', label: 'PIN (6 digits or more)', type: 'password' }, ...profileFields]} onSubmit={(v) => act(async () => { await api('/rozgar/assist', withSkills(v)); reload(); }, 'Worker registered')} />
    {team && <Table head={['Team member', 'Skill', 'Area']} rows={team.map((w) => [w.name, w.skills.join(', '), w.area])} />}</>;
}
