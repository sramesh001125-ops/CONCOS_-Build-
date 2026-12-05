import { useState } from 'react';
import { api, useData, useAct, useApp, Form, Table, today, type Field } from './ui.tsx';
import { SKILLS } from '../shared/catalog.ts';
import { PayBox } from './payments.tsx';
import { useAddas, addaOptions } from './addas.tsx';
import { WORK_TYPES, WAGE_UNITS, EMPLOYERS, PLACE_NAMES } from '../shared/exchange.ts';

export const profileFields: Field[] = [{ k: 'skill', label: 'Skill', options: SKILLS }, { k: 'area', label: 'Work area' }, { k: 'state', label: 'State', optional: true }, { k: 'district', label: 'District', optional: true }, { k: 'city', label: 'City', optional: true }, { k: 'rate', label: 'Daily rate (Rs)', type: 'number' }, { k: 'experience', label: 'Years of experience', type: 'number', optional: true }, { k: 'adult', label: 'I am 18 or older', type: 'check' }, { k: 'consent', label: 'I agree that hirers may see my work profile', type: 'check' }];
export const withSkills = (v: any) => ({ ...v, skills: v.skill ? [v.skill] : [] });

export function PostWork() {
  const [addas] = useAddas();
  const { user } = useApp(); const act = useAct(); const [jobs, reload] = useData<any[]>('/rozgar/jobs'); const [projects] = useData<any[]>(user.org ? '/projects' : null);
  const [match, setMatch] = useState<any>(null);
  return <>
    <p className="hint">Distance search works for these localities and towns: {PLACE_NAMES.join(', ')}.</p>
    <Form button="Post work" fields={[{ k: 'title', label: 'Work needed' }, { k: 'details', label: 'Terms and conditions of work', type: 'area', optional: true }, { k: 'type', label: 'Employment type', options: WORK_TYPES }, { k: 'skill', label: 'Skill', options: SKILLS }, { k: 'area', label: 'Work area' },
      { k: 'wage', label: 'Wage offered (Rs)', type: 'number' }, { k: 'wageUnit', label: 'Wage is per', options: WAGE_UNITS }, { k: 'hours', label: 'Working hours', value: '8 hours a day' }, { k: 'date', label: 'Start date', type: 'date', value: today() }, { k: 'days', label: 'Days', type: 'number', value: 1 }, { k: 'positions', label: 'Workers needed', type: 'number', value: 1 },
      { k: 'category', label: 'Employer category', options: user.role === 'hirer' ? ['Individual'] : EMPLOYERS }, { k: 'department', label: 'Site or department', optional: true }, { k: 'certificates', label: 'Required certifications (comma separated)', optional: true }, { k: 'accommodation', label: 'Accommodation provided', type: 'check' }, { k: 'transport', label: 'Transport provided', type: 'check' },
      { k: 'state', label: 'State', optional: true }, { k: 'district', label: 'District', optional: true }, { k: 'city', label: 'City', optional: true }, { k: 'pincode', label: 'Postal code', optional: true }, { k: 'addaId', label: 'Nearest Labour Adda', options: addaOptions(addas?.addas), optional: true },
      { k: 'payFrequency', label: 'Wage payment frequency', options: ['Daily', 'Weekly', 'Fortnightly', 'Monthly', 'On completion'] }, { k: 'food', label: 'Food arrangement', optional: true }, { k: 'travelPaid', label: 'Travel reimbursement', optional: true }, { k: 'returnTravel', label: 'Return travel arrangement', optional: true }, { k: 'grievance', label: 'Grievance contact', optional: true },
      ...(projects?.length ? [{ k: 'projectId', label: 'Link to project', options: [['', 'None'], ...projects.map((p) => [p.id, p.name])] } as Field] : [])]}
      onSubmit={(v) => act(async () => { await api('/rozgar/jobs', v); reload(); }, 'Posted')} />
    {jobs?.filter((j) => j.mine).map((j) => <div className="card" key={j.id}><h3>{j.title}</h3><p>{j.date} · Rs {j.rate} · {j.filled}/{j.positions} filled</p>
      <button className="alt" onClick={() => act(async () => setMatch({ job: j, ...(await api(`/rozgar/match/${j.id}`)) }), 'Suggestions ready')}>Suggest workers</button>
      {match?.job.id === j.id && <>{!match.matches.length && <p>No matching worker yet.</p>}{match.matches.map((m: any) => <div className="card" key={m.id}><b>{m.worker.name}</b> · Rs {m.worker.rate} · {m.worker.area}<br /><small>{m.reasons.join(' · ')}</small><br />
        <button onClick={() => act(() => api('/rozgar/request', { jobId: j.id, workerId: m.id }), 'Request sent')}>Send request</button></div>)}</>}
    </div>)}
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
        <p>{b.job.date} · {b.job.days} day(s) · Rs {b.job.wage} per {b.job.wageUnit} · {b.job.type} · {b.job.area}<br />{b.worker.name} ↔ {b.hirer.name}{b.job.hours && <><br />{b.job.hours} · accommodation {[b.job.city, b.job.payFrequency && `paid ${b.job.payFrequency}`, b.job.food && `food: ${b.job.food}`, b.job.travelPaid && `travel: ${b.job.travelPaid}`, b.job.returnTravel && `return: ${b.job.returnTravel}`, b.job.grievance && `grievance: ${b.job.grievance}`].filter(Boolean).join(' · ')}{b.job.accommodation ? 'yes' : 'no'} · transport {b.job.transport ? 'yes' : 'no'}</>}{b.job.details && <><br />{b.job.details}</>}{b.shortlisted && <><br /><span className="tag">shortlisted</span></>}<br />{other.phone ? `Phone: ${other.phone}` : t('Phone shows after both confirm.')}</p>
        {b.startCode && <p>{t('Start code')}: <b>{b.startCode}</b> (give to the worker on arrival)</p>}
        <div className="row">
          {myTurn && <><button onClick={() => respond(b.id, true)}>{t('Accept')}</button><button className="alt" onClick={() => respond(b.id, false)}>{t('Decline')}</button></>}
          {w && b.state === 'confirmed' && <button onClick={() => ask(b.id, t('Start code'), (v) => go(b.id, 'start', { startCode: v }))}>{t('Start work')}</button>}
          {!w && b.state === 'confirmed' && <button className="alt" onClick={() => go(b.id, 'noshow')}>No-show</button>}
          {!w && b.state === 'started' && <button onClick={() => go(b.id, 'complete')}>Work completed</button>}
                    {w && b.state === 'paid' && <><button onClick={() => go(b.id, 'received')}>{t('Money received')} (Rs {b.payment.amount})</button><button className="alt" onClick={() => ask(b.id, 'What is wrong?', (v) => go(b.id, 'notreceived', { text: v }))}>{t('Not received or wrong')}</button></>}
          {['completed', 'paid', 'closed'].includes(b.state) && <button className="alt" onClick={() => ask(b.id, 'Rating 1 to 5', (v) => go(b.id, 'rate', { stars: v }))}>Rate</button>}
          {pending && (b.initiatedBy === 'worker') === w && <button className="alt" onClick={() => go(b.id, 'withdraw')}>{t('Withdraw')}</button>}
          {!w && pending && b.initiatedBy === 'worker' && <button className="alt" onClick={() => go(b.id, 'shortlist')}>{t(b.shortlisted ? 'Remove from shortlist' : 'Shortlist')}</button>}
          {b.state === 'confirmed' && <button className="alt" onClick={() => go(b.id, 'cancel')}>{t('Cancel')}</button>}
          <button className="alt" onClick={() => ask(b.id, 'What happened?', (v) => go(b.id, 'complain', { text: v }))}>{t('Complain')}</button>
        </div>
        {b.payment && <p className="hint">Rs {b.payment.amount} · {b.payment.method} {b.payment.reference}{b.payment.disputed && ` · disputed: ${b.payment.disputed}`}</p>}
        {!w && b.state === 'completed' && <PayBox target={{ bookingId: b.id }} onRecord={(v) => go(b.id, 'pay', v)} />}
        {asking?.id === b.id && <form className="row" onSubmit={(e) => { e.preventDefault(); if (answer.trim()) { asking!.fn(answer.trim()); setAsking(null); } }}>
          <label>{asking!.q}<input autoFocus required value={answer} onChange={(e) => setAnswer(e.target.value)} /></label>
          <button>OK</button><button type="button" className="alt" aria-label="Close" onClick={() => setAsking(null)}>Close</button></form>}
      </div>;
    })}<Complaints /></>;
}

function Complaints() {
  const act = useAct(); const [list, reload] = useData<any[]>('/rozgar/complaints'); const [text, setText] = useState('');
  const send = (id: string, action: string) => act(async () => { await api('/rozgar/complaints/update', { id, action, text: text || action }); setText(''); reload(); });
  if (!list?.length) return null;
  return <><h3>Complaints and appeals</h3><p className="hint">The two parties answer each other. There is no independent grievance officer in this version.</p>
    {list.map((x) => <div className="card" key={x.id}><b>{x.job}</b> <span className="tag">{x.status}</span><p>{x.text}{x.answer && <><br />Answer: {x.answer}</>}{x.appeal && <><br />Appeal: {x.appeal}</>}<br /><small>Answer due {x.due}</small></p>
      {((!x.mine && x.status === 'open') || (x.mine && x.status === 'answered')) && <label>{x.mine ? 'Appeal' : 'Answer'}<input value={text} onChange={(e) => setText(e.target.value)} /></label>}
      <div className="row">{!x.mine && x.status === 'open' && <button disabled={!text.trim()} onClick={() => send(x.id, 'answer')}>Send answer</button>}
        {x.mine && x.status === 'answered' && <button disabled={!text.trim()} onClick={() => send(x.id, 'appeal')}>Appeal</button>}
        {x.mine && x.status !== 'resolved' && <button className="alt" onClick={() => send(x.id, 'resolve')}>Close complaint</button>}</div></div>)}</>;
}

export function Messages() {
  const act = useAct(); const [list, reload] = useData<any[]>('/rozgar/sms'); const [notices, reNotices] = useData<any>('/notices');
  const reply = (code: string, r: string) => act(async () => { await api('/rozgar/sms-reply', { code, reply: r }); reload(); }, 'Reply recorded');
  return <><h3>Notifications</h3>
    {notices && <div className="row"><button className="alt small" onClick={() => act(async () => { await api('/notices/read', {}); reNotices(); })}>Mark all read</button>
      <button className="alt small" onClick={() => act(async () => { await api('/notices/settings', { on: !notices.on }); reNotices(); })}>{notices.on ? 'Turn notifications off' : 'Turn notifications on'}</button></div>}
    {notices && !notices.items.length && <p>No notifications yet.</p>}
    {notices?.items.map((n: any) => <button key={n.id} className="attention" onClick={() => { if (n.to) location.hash = '/' + n.to; }}><i /><span>{n.read ? n.text : <b>{n.text}</b>}<br /><small className="hint">{new Date(n.at).toLocaleDateString('en-CA')}</small></span></button>)}
    <h3>SMS simulator</h3><p className="msg">SMS simulator. No real SMS is sent in this version.</p>
    {list?.map((m) => <div className="card" key={m.id}>{m.text}{m.code && <div className="row"><button onClick={() => reply(m.code, '1')}>Reply 1 (yes)</button><button className="alt" onClick={() => reply(m.code, '2')}>Reply 2 (no)</button></div>}</div>)}</>;
}

export function Assist() {
  const act = useAct(); const { user } = useApp(); const [team, reload] = useData<any[]>(user.role === 'mastri' ? '/rozgar/team' : null);
  return <><p>Register a worker who has no smartphone. Read the consent line aloud and let the worker choose the PIN.</p>
    <Form button="Register" fields={[{ k: 'name', label: 'Name' }, { k: 'phone', label: 'Mobile' }, { k: 'pin', label: 'PIN (6 digits or more)', type: 'password' }, ...profileFields]} onSubmit={(v) => act(async () => { await api('/rozgar/assist', withSkills(v)); reload(); }, 'Worker registered')} />
    {user.role === 'mastri' && <p className="hint">The worker you register here joins your team. This does not let you accept work for them or see their pay. They can give those permissions separately from their own sign-in.</p>}
    {team && <Table head={['Team member', 'Skill', 'Area', 'Membership']} rows={team.map((w) => [w.name, w.skills.join(', '), w.area, w.membership])} />}</>;
}
