// Employment and Workforce Exchange screens: job search, workforce search, profile, mastri, recruitment and earnings.
import { useState } from 'react';
import { Mic } from 'lucide-react';
import { api, useData, useAct, useApp, listen, Form, Table, Add, today } from './ui.tsx';
import { SKILLS } from '../shared/catalog.ts';
import { DayBox, useAddas, addaOptions } from './addas.tsx';
import { filterJobs, filterWorkers, freeBetween, PLACE_NAMES, WORK_TYPES, EMPLOYERS, LEVELS, TRAVEL, type JobFilter, type WorkerFilter } from '../shared/exchange.ts';

const go = (path: string) => { location.hash = '/' + path; };
const plus = (n: number) => new Date(Date.parse(today()) + n * 864e5).toISOString().slice(0, 10);
const OPEN = ['applied', 'requested', 'waitlisted', 'confirmed', 'started'];

function Search({ value, onChange, hint }: { value: string; onChange: (s: string) => void; hint: string }) {
  const { t, lang, say } = useApp();
  return <div className="finder"><input type="search" aria-label={t(hint)} placeholder={t(hint)} value={value} onChange={(e) => onChange(e.target.value)} />
    <button type="button" className="alt icon" aria-label={t('Voice')} onClick={() => listen(lang, onChange, say)}><Mic size={18} /></button></div>;
}
function Pick({ label, value, options, onChange, any = 'All' }: { label: string; value: string; options: (string | [string, string])[]; onChange: (v: string) => void; any?: string }) {
  const { t } = useApp();
  return <label>{t(label)}<select value={value} onChange={(e) => onChange(e.target.value)}><option value="">{t(any)}</option>{options.map((o) => { const [a, b] = Array.isArray(o) ? o : [o, o]; return <option key={a} value={a}>{t(b)}</option>; })}</select></label>;
}
function Box({ label, value, onChange, type = 'text', list }: { label: string; value: any; onChange: (v: string) => void; type?: string; list?: string }) {
  const { t } = useApp();
  return <label>{t(label)}<input type={type} min={type === 'number' ? 0 : undefined} list={list} value={value ?? ''} onChange={(e) => onChange(e.target.value)} /></label>;
}
function Tick({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  const { t } = useApp();
  return <label className="check"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} /> {t(label)}</label>;
}
const Places = () => <datalist id="places">{PLACE_NAMES.map((p) => <option key={p} value={p} />)}</datalist>;
function Tabs({ tabs, tab, set }: { tabs: string[]; tab: string; set: (t: string) => void }) {
  const { t } = useApp();
  return <div className="row" role="tablist">{tabs.map((x) => <button key={x} role="tab" aria-selected={tab === x} className={tab === x ? '' : 'alt'} onClick={() => set(x)}>{t(x)}</button>)}</div>;
}
function Chips({ options, on, set }: { options: string[]; on: string[]; set: (v: string[]) => void }) {
  const { t } = useApp();
  return <div className="chips">{options.map((o) => <button type="button" key={o} aria-pressed={on.includes(o)} className={on.includes(o) ? 'small' : 'alt small'} onClick={() => set(on.includes(o) ? on.filter((x) => x !== o) : [...on, o])}>{t(o)}</button>)}</div>;
}
const useSaved = () => {
  const [list, reload] = useData<any[]>('/rozgar/saved'); const act = useAct();
  const has = (kind: string, ref: string) => !!list?.some((x) => x.kind === kind && x.ref === ref);
  const put = (body: object, done = 'Saved') => act(async () => { await api('/rozgar/saved', body); reload(); }, done);
  return { list: list ?? [], has, put, toggle: (kind: string, ref: string) => put({ kind, ref, on: !has(kind, ref) }, has(kind, ref) ? 'Removed' : 'Saved') };
};

export function FindWork() {
  const { t, user } = useApp(); const act = useAct(); const saved = useSaved();
  const [addas] = useAddas(); const [jobs] = useData<any[]>('/rozgar/jobs'); const [rec] = useData<any[]>('/rozgar/recommended'); const [bookings, reload] = useData<any[]>('/rozgar/bookings');
  const [team] = useData<any[]>(user.role === 'mastri' ? '/rozgar/team' : null);
  const [tab, setTab] = useState('All jobs'); const [f, setF] = useState<JobFilter>({}); const [who, setWho] = useState(''); const [name, setName] = useState('');
  const set = (k: keyof JobFilter) => (v: any) => setF((s) => ({ ...s, [k]: v }));
  const numbers = (x: JobFilter) => ({ ...x, km: Number(x.km) || 0, min: Number(x.min) || 0, max: Number(x.max) || 0, maxDays: Number(x.maxDays) || 0 });
  const act2 = (path: string, body: object, done: string) => act(async () => { await api(path, body); reload(); }, done);
  const others = (jobs ?? []).filter((j) => !j.mine);
  const matched = filterJobs(others, numbers(f), user.profile?.area ?? '');
  const shown = tab === 'Recommended' ? (rec ?? []) : tab === 'Saved' ? matched.filter((j) => saved.has('job', j.id)) : matched;
  const my = (bookings ?? []).filter((b) => b.side === 'worker');
  const history = my.filter((b) => b.initiatedBy === 'worker'), invites = my.filter((b) => b.initiatedBy === 'hirer' && ['requested', 'waitlisted'].includes(b.state)), upcoming = my.filter((b) => ['confirmed', 'started'].includes(b.state));
  const booking = (jobId: string) => my.find((b) => b.jobId === jobId && b.workerId === (who || user.id) && OPEN.includes(b.state));

  const line = (b: any) => <div className="card" key={b.id}><b>{b.job.title}</b> <span className="tag">{b.state}</span><br /><small>{b.hirer.name} · {b.job.area} · {b.job.date} · Rs {b.job.wage} per {b.job.wageUnit} · {b.worker.name}</small>
    {b.initiatedBy === 'hirer' && ['requested', 'waitlisted'].includes(b.state) && <div className="row"><button onClick={() => act2('/rozgar/respond', { bookingId: b.id, accept: true }, 'Accepted')}>{t('Accept')}</button><button className="alt" onClick={() => act2('/rozgar/respond', { bookingId: b.id, accept: false }, 'Declined')}>{t('Reject')}</button></div>}
    {b.initiatedBy === 'worker' && ['applied', 'waitlisted'].includes(b.state) && <div className="row"><button className="alt" onClick={() => act2('/rozgar/action', { bookingId: b.id, action: 'withdraw' }, 'Withdrawn')}>{t('Withdraw')}</button></div>}</div>;

  return <>
    <Places />
    {user.profile && <div className="row"><button className="alt" onClick={() => act(() => api('/rozgar/availability', { available: true }), 'You are shown as available')}>{t('I am available')}</button><button className="alt" onClick={() => act(() => api('/rozgar/availability', { available: false }), 'You are hidden from search')}>{t('Not available')}</button><button className="alt" onClick={() => go('myprofile')}>{t('My work profile')}</button></div>}
    {user.profile && <DayBox />}
    {user.role === 'mastri' && <label>{t('Apply for')}<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">{t('Myself')}</option>{team?.filter((w) => w.membership === 'active' && w.delegate).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}
    <Tabs tabs={['All jobs', 'Recommended', 'Saved', 'Applications', 'Invitations', 'Upcoming']} tab={tab} set={setTab} />
    {tab === 'Applications' && <>{!history.length && <p>{t('No applications yet.')}</p>}{history.map(line)}</>}
    {tab === 'Invitations' && <>{!invites.length && <p>{t('No invitations waiting.')}</p>}{invites.map(line)}</>}
    {tab === 'Upcoming' && <>{!upcoming.length && <p>{t('No upcoming bookings.')}</p>}{upcoming.map(line)}<p><a href="#/bookings">{t('Open My bookings')}</a></p></>}
    {['All jobs', 'Saved'].includes(tab) && <>
      <div className="chips">{([['Any day', ''], ['Work today', today()], ['Work tomorrow', plus(1)]] as const).map(([label, on]) => <button key={label} aria-pressed={(f.on ?? '') === on} className={(f.on ?? '') === on ? 'small' : 'alt small'} onClick={() => set('on')(on)}>{t(label)}</button>)}</div>
      <Search value={f.q ?? ''} onChange={set('q')} hint="Search jobs, skills, areas or companies" />
      <details className="card"><summary>{t('Filters')}</summary>
        <div className="filters">
          <Box label="Location" value={f.area} onChange={set('area')} list="places" />
          <Box label="State" value={f.state} onChange={set('state')} />
          <Box label="District" value={f.district} onChange={set('district')} />
          <Box label="City" value={f.city} onChange={set('city')} />
          <Pick label="Labour Adda" value={f.adda ?? ''} options={addaOptions(addas?.addas).slice(1)} onChange={set('adda')} />
          <Box label="Work on this date" type="date" value={f.on} onChange={set('on')} />
          <Box label="Within km" type="number" value={f.km} onChange={set('km')} />
          <Pick label="Skill" value={f.skill ?? ''} options={SKILLS as unknown as string[]} onChange={set('skill')} />
          <Box label="Minimum wage (Rs/day)" type="number" value={f.min} onChange={set('min')} />
          <Box label="Maximum wage (Rs/day)" type="number" value={f.max} onChange={set('max')} />
          <Pick label="Employment type" value={f.type ?? ''} options={WORK_TYPES} onChange={set('type')} />
          <Box label="Longest duration (days)" type="number" value={f.maxDays} onChange={set('maxDays')} />
          <Box label="Starting from" type="date" value={f.from} onChange={set('from')} />
          <Pick label="Employer category" value={f.employer ?? ''} options={EMPLOYERS} onChange={set('employer')} />
          <Pick label="Local or outstation" value={f.reach ?? ''} options={[['local', 'Local (within 40 km)'], ['outstation', 'Outstation']]} onChange={set('reach')} />
        </div>
        <Tick label="Accommodation provided" on={!!f.accommodation} onChange={set('accommodation')} />
        <Tick label="Transport provided" on={!!f.transport} onChange={set('transport')} />
        <p className="hint">{t('Distances are straight lines between locality centres, from your work area or the location typed.')}</p>
        <div className="row"><Box label="Name this search" value={name} onChange={setName} /><button className="alt" disabled={!name.trim()} onClick={() => { saved.put({ kind: 'search', ref: name.trim(), name: name.trim(), filter: numbers(f), alert: true }, 'Search saved. You will be notified of new matching work.'); setName(''); }}>{t('Save search with alert')}</button><button className="alt" onClick={() => setF({})}>{t('Clear filters')}</button></div>
      </details>
      {saved.list.filter((x) => x.kind === 'search').map((x) => <div className="row" key={x.id}><button className="alt small" onClick={() => setF(x.filter)}>{x.name}</button><button className="alt small" onClick={() => saved.put({ kind: 'search', ref: x.ref, on: false }, 'Removed')}>{t('Delete')}</button></div>)}
    </>}
    {['All jobs', 'Recommended', 'Saved'].includes(tab) && <>
      <h3>{t(tab === 'Recommended' ? 'Recommended for you' : 'Open opportunities')} ({shown.length})</h3>
      {!shown.length && <p>{t('No open work right now.')}</p>}
      {shown.map((j: any) => {
        const b = booking(j.id), left = Math.max(0, j.positions - j.filled);
        return <div className="card offer" key={j.id}><h3>{j.title}</h3>
          <p>{j.employer} <span className="tag">{t(j.category ?? 'Employer')}</span><br /><small>{t(j.skill)} · {j.area}{j.km !== null && j.km !== undefined && ` · about ${j.km} km`} · {t(j.type)}<br />Starts {j.date} · {j.days} day(s) · {j.hours ?? '8 hours a day'}<br />Accommodation {j.accommodation ? 'yes' : 'no'} · Transport {j.transport ? 'yes' : 'no'}{j.certificates?.length ? ` · Needs: ${j.certificates.join(', ')}` : ''}</small></p>
          <div className="pair"><b className="ok">₹{j.wage ?? j.rate} per {j.wageUnit ?? 'day'}</b><span>{left} of {j.positions} places open</span></div>
          {j.details && <p>{j.details}</p>}
          {j.match && <p className="hint">Why recommended: {j.match.reasons.join('. ')}.</p>}
          <div className="row">{b ? <><span className="tag">{b.state}</span><button className="alt" onClick={() => go('bookings')}>{t('View booking')}</button></> : <button onClick={() => act2('/rozgar/apply', { jobId: j.id, workerId: who || undefined }, 'Applied')}>{t('Apply now')}</button>}
            <button className="alt" aria-pressed={saved.has('job', j.id)} onClick={() => saved.toggle('job', j.id)}>{t(saved.has('job', j.id) ? 'Remove saved' : 'Save job')}</button></div></div>;
      })}
    </>}
  </>;
}

/** Terms written before any offer can be accepted. */
function OfferForm({ button, defaults, skills, onSubmit }: { button: string; defaults: { area: string; rate: number }; skills: string[]; onSubmit: (v: any) => Promise<unknown> }) {
  return <Form button={button} fields={[{ k: 'title', label: 'Work needed' }, { k: 'type', label: 'Employment type', options: WORK_TYPES }, { k: 'skill', label: 'Skill', options: skills }, { k: 'area', label: 'Work area', value: defaults.area }, { k: 'wage', label: 'Wage offered (Rs)', type: 'number', value: defaults.rate }, { k: 'wageUnit', label: 'Wage is per', options: ['day', 'week', 'month', 'piece'] }, { k: 'hours', label: 'Working hours', value: '8 hours a day' }, { k: 'date', label: 'Start date', type: 'date', value: today() }, { k: 'days', label: 'Days', type: 'number', value: 1 }, { k: 'accommodation', label: 'Accommodation provided', type: 'check' }, { k: 'transport', label: 'Transport provided', type: 'check' }, { k: 'details', label: 'Terms and conditions of work', type: 'area' }]}
    onSubmit={onSubmit} />;
}

export function FindWorkers() {
  const { t, user } = useApp(); const act = useAct(); const saved = useSaved();
  const [addas] = useAddas(); const [workers] = useData<any[]>('/rozgar/workers'); const [jobs] = useData<any[]>('/rozgar/jobs');
  const [tab, setTab] = useState('Individuals'); const [f, setF] = useState<WorkerFilter>({}); const [only, setOnly] = useState(false);
  const [invite, setInvite] = useState(''); const [picked, setPicked] = useState<string[]>([]); const [jobId, setJobId] = useState(''); const [compare, setCompare] = useState(false);
  const set = (k: keyof WorkerFilter) => (v: any) => setF((s) => ({ ...s, [k]: v }));
  const mine = jobs?.filter((j) => j.mine) ?? [];
  const kind = tab === 'Individuals' ? 'worker' : tab === 'Mastris' ? 'mastri' : 'team';
  const shown = filterWorkers(workers ?? [], { ...f, kind, km: Number(f.km) || 0, years: Number(f.years) || 0, max: Number(f.max) || 0, team: Number(f.team) || 0 }).filter((w) => !only || saved.has('worker', w.id));
  const chosen = (workers ?? []).filter((w) => picked.includes(w.id));
  const send = (path: string, body: object, done: string) => act(async () => { await api(path, body); setInvite(''); }, done);
  return <>
    <Places />
    <p className="hint">{t('Registered workers who are available now. No job posting is needed to browse.')} {t('This is the platform-wide exchange, not your own Workers register.')}</p>
    <Search value={f.q ?? ''} onChange={set('q')} hint="Search by name, skill or area" />
    <Tabs tabs={['Individuals', 'Mastris', 'Teams']} tab={tab} set={setTab} />
    <div className="chips">{([['Anyone listed', ''], ['Available today', today()], ['Available tomorrow', plus(1)]] as const).map(([label, on]) => <button key={label} aria-pressed={(f.on ?? '') === on} className={(f.on ?? '') === on ? 'small' : 'alt small'} onClick={() => set('on')(on)}>{t(label)}</button>)}</div>
    {!!f.on && <p className="hint">{t('Shows only people who declared availability for that date and whose declaration has not expired.')}</p>}
    <details className="card"><summary>{t('Filters')}</summary>
      <b>{t('Skills (all selected must match)')}</b><Chips options={SKILLS as unknown as string[]} on={f.skills ?? []} set={set('skills')} />
      <div className="filters">
        <Box label="State" value={f.state} onChange={set('state')} />
        <Box label="District" value={f.district} onChange={set('district')} />
        <Box label="City" value={f.city} onChange={set('city')} />
        <Pick label="Labour Adda" value={f.adda ?? ''} options={addaOptions(addas?.addas).slice(1)} onChange={set('adda')} />
        <Box label="Available on" type="date" value={f.on} onChange={set('on')} />
        <Box label="Location" value={f.area} onChange={set('area')} list="places" />
        <Box label="Within km" type="number" value={f.km} onChange={set('km')} />
        <Box label="Years of experience, at least" type="number" value={f.years} onChange={set('years')} />
        <Box label="Highest wage (Rs/day)" type="number" value={f.max} onChange={set('max')} />
        <Box label="Needed from" type="date" value={f.from} onChange={set('from')} />
        <Box label="Needed until" type="date" value={f.to} onChange={set('to')} />
        <Box label="Smallest team size" type="number" value={f.team} onChange={set('team')} />
        <Box label="Certification" value={f.certificate} onChange={set('certificate')} />
      </div>
      <Tick label="Has work completed on BuildCOSE" on={!!f.verified} onChange={set('verified')} />
      <Tick label="Shortlisted only" on={only} onChange={setOnly} />
      <Tick label="Willing to relocate" on={!!f.relocate} onChange={set('relocate')} />
      <button className="alt small" onClick={() => { setF({}); setOnly(false); }}>{t('Clear filters')}</button>
    </details>
    <p><small>{shown.length} {t('found')}</small></p>
    {!shown.length && <p>{t('No matching worker yet.')}</p>}
    {shown.map((w) => <div className="card offer" key={w.id}><h3>{w.name} <span className="tag">{t(w.status)}</span></h3>
      <p>{w.skills.map(t).join(', ')} · {t(w.level ?? 'Skilled')} · {w.experience ?? 0} years experience{w.team > 0 && ` · team of ${w.team + 1}`}<br />
        <small>{w.workerNo} · {w.area}{w.km !== null && ` · about ${w.km} km`} · {w.passport.days} days of work recorded here{w.passport.rating ? ` · rating ${w.passport.rating}` : ''}{w.certificates?.length ? ` · States: ${w.certificates.join(', ')}` : ''}{w.day ? ` · declared ${w.day.from} to ${w.day.until}, updated ${new Date(w.day.updatedAt).toLocaleDateString('en-IN')}` : ''}<br />{t(w.travel ?? 'Local only')} · {w.languages}{w.needsAccommodation ? ' · needs accommodation' : ''}{w.needsTransport ? ' · needs transport' : ''}</small></p>
      <div className="pair"><span>{f.from ? <span className="ok">{freeBetween(w, f.from, f.to || f.from) ? t('Free on these dates') : ''}</span> : null}</span><b>₹{w.rate}/day</b></div>
      <div className="row"><button onClick={() => setInvite(invite === w.id ? '' : w.id)}>{t(tab === 'Teams' ? 'Hire whole team' : 'Invite to work')}</button>
        <button className="alt" aria-pressed={saved.has('worker', w.id)} onClick={() => saved.toggle('worker', w.id)}>{t(saved.has('worker', w.id) ? 'Remove from shortlist' : 'Shortlist')}</button>
        {user.role === 'mastri' && w.role === 'worker' && <button className="alt" onClick={() => send('/rozgar/team/invite', { workerId: w.id }, 'Invitation sent. The worker has to agree.')}>{t('Ask to join my team')}</button>}</div>
      <Tick label="Select to compare or invite together" on={picked.includes(w.id)} onChange={(v) => setPicked(v ? [...picked, w.id] : picked.filter((x) => x !== w.id))} />
      {invite === w.id && (tab === 'Teams'
        ? <OfferForm button="Send offer to the team" defaults={w} skills={SKILLS as unknown as string[]} onSubmit={(v) => send('/rozgar/offer-team', { ...v, mastriId: w.id }, 'Team offer sent. Each person is booked only after acceptance.')} />
        : <>
          {mine.length > 0 && <><b>{t('Invite to a job you posted')}</b><div className="row">{mine.map((j) => <button key={j.id} className="alt small" onClick={() => send('/rozgar/request', { jobId: j.id, workerId: w.id }, 'Request sent')}>{j.title}</button>)}</div></>}
          <b>{t('Or send a work offer with terms')}</b>
          <OfferForm button="Send work offer" defaults={w} skills={w.skills} onSubmit={(v) => send('/rozgar/offer', { ...v, workerId: w.id }, 'Work offer sent')} />
        </>)}
    </div>)}
    {picked.length > 0 && <div className="card feature2"><b>{picked.length} {t('selected')}</b>
      <div className="row"><button className="alt" onClick={() => setCompare(!compare)}>{t('Compare')}</button><button className="alt" onClick={() => setPicked([])}>{t('Clear')}</button></div>
      {compare && <Table head={['Name', 'Skills', 'Years', 'Rs/day', 'Area', 'Days recorded', 'Status']} rows={chosen.map((w) => [w.name, w.skills.join(', '), w.experience ?? 0, w.rate, w.area, w.passport.days, w.status])} />}
      {mine.length ? <><label>{t('Invite all to a requirement you posted')}<select value={jobId} onChange={(e) => setJobId(e.target.value)}><option value="">{t('Choose')}</option>{mine.map((j) => <option key={j.id} value={j.id}>{j.title} · {j.date} · {j.positions - j.filled} open</option>)}</select></label>
        <button disabled={!jobId} onClick={() => act(async () => { await api('/rozgar/invite-many', { jobId, workerIds: picked }); setPicked([]); }, 'Invitations sent')}>{t('Send invitations')}</button></> : <p><a href="#/post">{t('Post a requirement to invite several workers at once')}</a></p>}
    </div>}
    <p className="row"><button className="gold" onClick={() => go('labourai')}>{t('Ask AI to find my workforce')}</button><button className="alt" onClick={() => go('recruit')}>{t('Recruitment dashboard')}</button></p>
  </>;
}

export function MyProfile() {
  const [p, reload] = useData<any>('/rozgar/profile'); const [teams, reTeams] = useData<any[]>('/rozgar/team'); const { user } = useApp();
  if (p === undefined) return <p data-loading>Loading…</p>;
  if (!p) return <p>Only registered workers and mastris have a work profile.</p>;
  return <><Places />{user.role === 'worker' && <Memberships teams={teams ?? []} reload={reTeams} />}<ProfileForm key={p.workerNo + p.blocked.length} p={p} reload={reload} /></>;
}
function Memberships({ teams, reload }: { teams: any[]; reload: () => void }) {
  const { t } = useApp(); const act = useAct();
  const answer = (mastriId: string, body: object) => act(async () => { await api('/rozgar/team/respond', { mastriId, ...body }); reload(); });
  if (!teams.length) return null;
  return <><h3>{t('My teams')}</h3><p className="hint">{t('Joining a team does not let anyone book you. Each permission below is separate and you can withdraw it at any time.')}</p>
    {teams.map((m) => <div className="card" key={m.mastriId}><b>{m.name}</b> <span className="tag">{m.membership}</span>
      {m.membership === 'invited' && <div className="row"><button onClick={() => answer(m.mastriId, { accept: true })}>{t('Join team')}</button><button className="alt" onClick={() => answer(m.mastriId, { accept: false })}>{t('Decline')}</button></div>}
      {m.membership === 'active' && <>
        <p>{t(m.delegate ? 'This mastri may accept work for you inside these limits.' : 'The mastri may propose work. Only you can confirm it.')}
          {m.delegate && m.authority && <><br /><small>{m.authority.skills.join(', ')} · from ₹{m.authority.minRate} a day · {m.authority.areas.join(', ') || 'any place'} · up to {m.authority.maxDays} days · {m.authority.from} to {m.authority.until}</small></>}</p>
        <Tick label="Mastri may see my attendance for this team's work" on={m.seeAttendance} onChange={(v) => answer(m.mastriId, { accept: true, delegate: m.delegate, limits: m.authority, seeAttendance: v })} />
        <Tick label="Mastri may see my wages for this team's work" on={m.seeWage} onChange={(v) => answer(m.mastriId, { accept: true, delegate: m.delegate, limits: m.authority, seeWage: v })} />
        <Add title={m.delegate ? 'Change booking limits' : 'Allow booking within limits'}><Form button="Give this permission" fields={[{ k: 'skills', label: 'Kinds of work (comma separated, empty means my skills)', optional: true, value: m.authority?.skills.join(', ') }, { k: 'minRate', label: 'Lowest daily wage (Rs)', type: 'number', optional: true, value: m.authority?.minRate }, { k: 'areas', label: 'Places (comma separated, empty means any)', optional: true, value: m.authority?.areas.join(', ') }, { k: 'maxDays', label: 'Longest assignment (days)', type: 'number', value: m.authority?.maxDays ?? 30 }, { k: 'from', label: 'Effective from', type: 'date', value: today() }, { k: 'until', label: 'Expires on', type: 'date', value: plus(90) }]}
          onSubmit={(v) => answer(m.mastriId, { accept: true, delegate: true, limits: v })} /></Add>
        <div className="row">{m.delegate && <button className="alt" onClick={() => answer(m.mastriId, { accept: true, delegate: false })}>{t('Stop booking permission')}</button>}<button className="alt" onClick={() => answer(m.mastriId, { accept: false })}>{t('Leave team')}</button></div></>}
    </div>)}</>;
}
function ProfileForm({ p, reload }: { p: any; reload: () => void }) {
  const { t } = useApp(); const act = useAct();
  const [v, setV] = useState<any>({ ...p, certificates: (p.certificates ?? []).join(', '), locations: (p.locations ?? []).join(', '), skill: p.skills[0], more: p.skills.slice(1), types: p.types ?? [], blocked: p.blocked ?? [] });
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const set = (k: string) => (x: any) => setV((s: any) => ({ ...s, [k]: x }));
  const save = () => act(async () => { await api('/rozgar/profile', { ...v, skills: [v.skill, ...v.more.filter((s: string) => s !== v.skill)] }); reload(); }, 'Profile saved');
  return <>
    <div className="card"><b>{p.workerNo}</b> · {p.name}<br /><small>{p.phone} · {t('Phone not verified')} · {t('Age 18 or above, as stated')} · {t(p.status)}</small><br /><small>{p.passport.jobs} completed assignment(s), {p.passport.days} work day(s) recorded here</small></div>
    <div className="card filters">
      <Pick label="Primary skill" value={v.skill} options={SKILLS as unknown as string[]} onChange={set('skill')} any="Choose" />
      <Pick label="Skill level" value={v.level ?? 'Skilled'} options={LEVELS} onChange={set('level')} any="Choose" />
      <Box label="Years of experience" type="number" value={v.experience} onChange={set('experience')} />
      <Box label="Qualifications and certifications (comma separated)" value={v.certificates} onChange={set('certificates')} />
      <Box label="Work area" value={v.area} onChange={set('area')} list="places" />
      <Box label="State" value={v.state} onChange={set('state')} />
      <Box label="District" value={v.district} onChange={set('district')} />
      <Box label="City" value={v.city} onChange={set('city')} />
      <Box label="Postal code (not shown to employers)" value={v.pincode} onChange={set('pincode')} />
      <Box label="Preferred locations (comma separated)" value={v.locations} onChange={set('locations')} />
      <Box label="Search radius (km)" type="number" value={v.radius} onChange={set('radius')} />
      <Box label="Daily rate (Rs)" type="number" value={v.rate} onChange={set('rate')} />
      <Box label="Expected monthly wage (Rs)" type="number" value={v.monthly} onChange={set('monthly')} />
      <Pick label="Travel or relocation" value={v.travel ?? 'Local only'} options={TRAVEL} onChange={set('travel')} any="Choose" />
      <Box label="Preferred language" value={v.languages} onChange={set('languages')} />
      <Box label="Available from" type="date" value={v.availableFrom} onChange={set('availableFrom')} />
    </div>
    <div className="card"><b>{t('Other skills')}</b><Chips options={(SKILLS as unknown as string[]).filter((s) => s !== v.skill)} on={v.more} set={set('more')} />
      <b>{t('Employment types I accept')}</b><Chips options={WORK_TYPES} on={v.types} set={set('types')} />
      <Tick label="I need accommodation for outstation work" on={!!v.needsAccommodation} onChange={set('needsAccommodation')} />
      <Tick label="I need transport" on={!!v.needsTransport} onChange={set('needsTransport')} />
      <Tick label="Show my profile in workforce searches" on={v.searchable !== false} onChange={set('searchable')} />
      <Tick label="Send me notifications" on={v.notify !== false} onChange={set('notify')} /></div>
    <div className="card"><b>{t('Availability calendar')}</b>
      {p.busy.map(([a, b]: string[]) => <div className="pair" key={a + b}><span>{a} to {b}</span><span className="tag">{t('Booked')}</span></div>)}
      {v.blocked.map(([a, b]: string[], i: number) => <div className="pair" key={i}><span>{a} to {b}</span><button className="alt small" onClick={() => set('blocked')(v.blocked.filter((_: any, j: number) => j !== i))}>{t('Remove')}</button></div>)}
      <div className="filters"><Box label="Not available from" type="date" value={from} onChange={setFrom} /><Box label="Not available until" type="date" value={to} onChange={setTo} /></div>
      <button className="alt small" disabled={!from} onClick={() => { set('blocked')([...v.blocked, [from, to || from]]); setFrom(''); setTo(''); }}>{t('Add dates')}</button></div>
    <button onClick={save}>{t('Save profile')}</button>
    <p className="hint">{t('No Aadhaar or identity document is asked for. Nothing in this profile is verified by BuildCOSE.')}</p>
  </>;
}

export function Earnings() {
  const [rows] = useData<any[]>('/rozgar/earnings'); const { t } = useApp();
  if (!rows) return <p data-loading>Loading…</p>;
  return <>{rows.map((w) => <div key={w.workerId}><h3>{w.name}</h3>
    <div className="kpis"><div className="card"><small className="hint">{t('Recorded as paid')}</small><br /><strong>{w.paid === null ? t('Not shared') : `₹${w.paid.toLocaleString('en-IN')}`}</strong></div><div className="card"><small className="hint">{t('Outstanding (estimate)')}</small><br /><strong>{w.outstanding === null ? t('Not shared') : `₹${w.outstanding.toLocaleString('en-IN')}`}</strong></div></div>
    <b>{t('Attendance and wages')}</b><Table head={['Date', 'Employer', 'Status', 'Wage', 'Approved']} rows={w.attendance.map((a: any) => [a.date, a.employer, a.status, a.wage, a.approved ? 'yes' : 'not yet'])} />
    <b>{t('Work history')}</b><Table head={['Work', 'Employer', 'Start', 'Days']} rows={w.history.map((h: any) => [h.title, h.employer, h.date, h.days])} /></div>)}
    <p className="hint">{t('Payments are what the employer recorded by hand. BuildCOSE does not move or confirm money.')}</p></>;
}

export function Mastri() {
  const { t, user } = useApp(); const act = useAct();
  const [team] = useData<any[]>('/rozgar/team'); const [jobs] = useData<any[]>('/rozgar/jobs'); const [quotes, reload] = useData<any[]>('/rozgar/quotes');
  const [members, setMembers] = useState<string[]>([]); const [jobId, setJobId] = useState(''); const [rate, setRate] = useState(''); const [notes, setNotes] = useState('');
  const bookable = [{ id: user.id, name: `${user.name} (me)` }, ...(team ?? []).filter((w) => w.membership === 'active').map((w) => ({ id: w.id, name: w.delegate ? w.name : `${w.name} (will confirm)` }))];
  const others = (jobs ?? []).filter((j) => !j.mine);
  const send = (body: object, path = '/rozgar/quote') => act(async () => { await api(path, body); reload(); setMembers([]); });
  return <>
    <div className="big">{([['myprofile', 'My work profile'], ['rozgar', 'Find work and contracts'], ['search', 'Recruit workers'], ['bookings', 'Team bookings'], ['earnings', 'Earnings and attendance'], ['recruit', 'Recruitment dashboard'], ['assist', 'Help register'], ['messages', 'Invitations and notices']] as const).map(([to, label]) => <button key={to} className="alt" onClick={() => go(to)}>{t(label)}</button>)}</div>
    <h3>{t('My team')}</h3><Table head={['Name', 'Skills', 'Area', 'Membership', 'May book', 'Status']} rows={(team ?? []).map((w) => [w.name, w.skills.join(', '), w.area, w.membership, w.delegate ? 'yes' : 'no', w.status])} />
    <h3>{t('Submit a labour quotation')}</h3>
    <div className="card">
      <label>{t('Requirement')}<select value={jobId} onChange={(e) => setJobId(e.target.value)}><option value="">{t('Choose')}</option>{others.map((j) => <option key={j.id} value={j.id}>{j.title} · {j.employer} · {j.positions - j.filled} open</option>)}</select></label>
      <b>{t('Workers')}</b>{bookable.map((w) => <Tick key={w.id} label={w.name} on={members.includes(w.id)} onChange={(v) => setMembers(v ? [...members, w.id] : members.filter((x) => x !== w.id))} />)}
      <div className="filters"><Box label="Rate per worker per day (Rs)" type="number" value={rate} onChange={setRate} /><Box label="Notes" value={notes} onChange={setNotes} /></div>
      <button disabled={!jobId || !rate || !members.length} onClick={() => send({ jobId, memberIds: members, rate, notes })}>{t('Send quotation')}</button>
    </div>
    {quotes?.filter((q) => q.mine).map((q) => <div className="card" key={q.id}><b>{q.job}</b> <span className="tag">{q.status}</span><br /><small>{q.employer} · ₹{q.rate}/day · {q.workers.join(', ')}</small>{q.status === 'submitted' && <div className="row"><button className="alt" onClick={() => send({ quoteId: q.id, action: 'withdraw' }, '/rozgar/quote/decide')}>{t('Withdraw')}</button></div>}</div>)}
  </>;
}

export function Recruit() {
  const { t, user } = useApp(); const act = useAct();
  const [d, reload] = useData<any>('/rozgar/recruitment'); const [bookings, reB] = useData<any[]>('/rozgar/bookings'); const [quotes, reQ] = useData<any[]>('/rozgar/quotes');
  const [projects] = useData<any[]>(user.org && !['hirer', 'mastri'].includes(user.role) ? '/projects' : null);
  const [match, setMatch] = useState<any>(null); const [pid, setPid] = useState(''); const [plan, setPlan] = useState<any>(null);
  if (!d) return <p data-loading>Loading…</p>;
  const refresh = () => { reload(); reB(); reQ(); };
  const run = (path: string, body: object, done: string) => act(async () => { await api(path, body); refresh(); }, done);
  const applications = (bookings ?? []).filter((b) => b.side === 'hirer' && b.initiatedBy === 'worker' && ['applied', 'waitlisted'].includes(b.state));
  return <>
    <div className="row"><button className="gold" onClick={() => go('search')}>{t('Find and Recruit Workforce')}</button><button className="alt" onClick={() => go('post')}>{t('Post a requirement')}</button><button className="alt" onClick={() => go('bookings')}>{t('Bookings')}</button></div>
    <div className="kpis">{([['Own workers register', d.registered], ['Workers required', d.required], ['Confirmed', d.confirmed], ['Shortage', d.shortage], ['Open requests', d.requests], ['Applications received', d.applications], ['Invitations awaiting answer', d.invitations], ['Shortlisted', d.shortlisted], ['Wage commitment (Rs)', d.committed.toLocaleString('en-IN')]] as [string, any][]).map(([k, v]) => <div className="card" key={k}><small className="hint">{t(k)}</small><br /><strong>{v}</strong></div>)}</div>
    <h3>{t('Vacancies by project and skill')}</h3>
    {!d.vacancies.length && <p>{t('No open requirement. You can still search and shortlist workers.')}</p>}
    {d.vacancies.map((v: any) => <div className="card" key={v.id}><b>{v.title}</b> · {t(v.skill)}<br /><small>{v.project || v.department || t('General requirement')} · {v.area} · {v.date}</small>
      <div className="pair"><span>{v.confirmed} of {v.required} confirmed · {v.applications} application(s)</span><span className={v.shortage ? 'alert' : 'ok'}>{v.shortage ? `${v.shortage} short` : 'filled'}</span></div>
      {v.shortage > 0 && <button className="alt small" onClick={() => act(async () => setMatch({ id: v.id, ...(await api(`/rozgar/match/${v.id}`)) }), 'Suggestions ready')}>{v.matching} {t('matching and available')}</button>}
      {match?.id === v.id && match.matches.map((m: any) => <div className="card" key={m.id}><b>{m.worker.name}</b> · ₹{m.worker.rate}/day<br /><small>{m.reasons.join(' · ')}</small><br /><button className="small" onClick={() => run('/rozgar/request', { jobId: v.id, workerId: m.id }, 'Request sent')}>{t('Send invitation')}</button></div>)}
    </div>)}
    <h3>{t('Applications received')}</h3>
    {!applications.length && <p className="hint">{t('None waiting.')}</p>}
    {applications.map((b) => <div className="card" key={b.id}><b>{b.worker.name}</b> · {b.job.title}{b.shortlisted && <> <span className="tag">shortlisted</span></>}<div className="row"><button onClick={() => run('/rozgar/respond', { bookingId: b.id, accept: true }, 'Accepted')}>{t('Accept')}</button><button className="alt" onClick={() => run('/rozgar/action', { bookingId: b.id, action: 'shortlist' }, 'Saved')}>{t('Shortlist')}</button><button className="alt" onClick={() => run('/rozgar/respond', { bookingId: b.id, accept: false }, 'Declined')}>{t('Reject')}</button></div></div>)}
    {quotes?.some((q) => !q.mine) && <><h3>{t('Labour quotations')}</h3>{quotes.filter((q) => !q.mine).map((q) => <div className="card" key={q.id}><b>{q.mastri}</b> · {q.job} <span className="tag">{q.status}</span><br /><small>₹{q.rate}/day · {q.workers.join(', ')}{q.notes && ` · ${q.notes}`}</small>{q.status === 'submitted' && <div className="row"><button onClick={() => run('/rozgar/quote/decide', { quoteId: q.id, action: 'accept' }, 'Team booked')}>{t('Accept')}</button><button className="alt" onClick={() => run('/rozgar/quote/decide', { quoteId: q.id, action: 'reject' }, 'Rejected')}>{t('Reject')}</button></div>}</div>)}</>}
    <h3>{t('Upcoming worker availability')}</h3><Table head={['Name', 'Skills', 'Free from']} rows={d.upcoming.map((w: any) => [w.name, w.skills.join(', '), w.freeFrom])} />
    <h3>{t('AI workforce planning')}</h3>
    <div className="card">{projects && <Pick label="Project" value={pid} options={projects.map((p) => [p.id, p.name] as [string, string])} onChange={setPid} any="Choose" />}
      <p className="hint">{t('Labour demand, matching, booking follow-up, fair work, cash and audit agents read your records and propose. Nothing is booked without your approval.')}</p>
      <button disabled={!!projects && !pid} onClick={() => act(async () => setPlan(await api('/agent/run', { goal: 'Workforce planning and recruitment', projectId: pid || undefined, agents: [4, 2, 23, 9, 24, 25, 20, 22] })), 'Plan ready')}>{t('Plan my workforce')}</button>
      {plan?.steps?.flatMap((s: any) => s.findings ?? []).map((x: any, i: number) => <p key={i}><span className={`tag ${x.severity === 'ok' ? 'good' : 'watch'}`}>{x.severity}</span> {x.finding}</p>)}
      {plan && <p><a href="#/approvals">{t('Review proposed actions')}</a></p>}</div>
  </>;
}
