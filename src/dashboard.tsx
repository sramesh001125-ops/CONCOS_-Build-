// A different first screen for each kind of user, always from their own records.
import { Bot, Mic, Search, Handshake, Wallet, Megaphone, UserSearch, Mail, Plus, Package, HardHat, CalendarCheck } from 'lucide-react';
import { api, useData, useApp, useAct, listen } from './ui.tsx';

const go = (path: string) => { location.hash = '/' + path; };
export const rs = (n: number | null | undefined) => (n === null || n === undefined ? '—' : Math.abs(n) >= 1e7 ? `₹${(n / 1e7).toFixed(2)} Cr` : Math.abs(n) >= 1e5 ? `₹${(n / 1e5).toFixed(2)} L` : `₹${n.toLocaleString('en-IN')}`);
// Words typed here are carried to the command centre.
export let handoff = '';
export const takeHandoff = () => { const x = handoff; handoff = ''; return x; };

function Kpi({ label, value, note, to, tone }: { label: string; value: React.ReactNode; note: string; to: string; tone?: string }) {
  return <button className="kpi" onClick={() => go(to)}><small>{label}</small><strong className={tone}>{value}</strong><small>{note}</small></button>;
}
export const Progress = ({ value }: { value: number | null }) => value === null ? <small className="hint">Not recorded</small> : <><span>{value}%</span><div className="bar" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.min(100, value)}%` }} /></div></>;

function Ask() {
  const { lang, say } = useApp();
  const send = (text: string) => { handoff = text; go('command'); };
  return <form className="card feature" onSubmit={(e) => { e.preventDefault(); send(String(new FormData(e.currentTarget).get('goal') ?? '')); }}>
    <h3 style={{ gridColumn: '1/-1', margin: 0 }}><Bot size={20} aria-hidden="true" /> AI Managing Agent</h3>
    <label style={{ color: '#fff' }}>What needs your attention?<input name="goal" placeholder="e.g. Morning check of everything" /></label>
    <div className="row" style={{ margin: 0 }}><button type="button" className="ghost" onClick={() => listen(lang, send, say)}><Mic size={18} /> Speak</button><button className="gold">Run job</button></div>
  </form>;
}

function Attention({ d }: { d: any }) {
  return <div className="card"><b>Needs attention</b> <span className="tag watch">{d.attention.length}</span>
    {!d.attention.length && <p className="hint">Nothing flagged from your records.</p>}
    {d.attention.slice(0, 7).map((a: any, i: number) => <button key={i} className={`attention ${a.level}`} onClick={() => go(a.to)}><i /><span><b>{a.title}</b><br /><small className="hint">{a.sub}</small></span></button>)}
    <button className="alt small" style={{ marginTop: 10 }} onClick={() => go('approvals')}>Open approval centre ({d.kpi.approvals})</button>
  </div>;
}

export function Enterprise() {
  const { user, t } = useApp(); const [d] = useData<any>('/dashboard');
  if (!d) return <div className="empty" data-loading>Loading your site position…</div>;
  const k = d.kpi, can = (r: string[]) => r.includes(user.role);
  return <>
    <div className="pagehead wrap"><div style={{ flex: '1 1 240px' }}><h1>Management command centre</h1><p>{new Date(d.today).toLocaleDateString(`${document.documentElement.lang || 'en'}-IN-u-nu-latn`, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
      {can(['owner', 'manager']) && <button onClick={() => go('projects')}><Plus size={18} /> New project</button>}
      {can(['owner', 'manager', 'supervisor']) && <button className="gold" onClick={() => go('recruit')}><UserSearch size={18} /> {t('Find and Recruit Workforce')}</button>}</div>
    <div className="kpis">
      <Kpi label="Active projects" value={k.activeProjects} note={`${d.portfolio.filter((p: any) => p.state === 'Behind').length} behind schedule`} to="projects" />
      {k.openTenders !== null && <Kpi label="Open tenders" value={k.openTenders} note="Draft or submitted" to="tender" />}
      {d.money && <Kpi label="Accounts and cash flow" value="Open" note="Books, budget, profit" to="accounts" />}
      {d.money && <Kpi label="Receivables expected" value={rs(k.receivables)} note="From the cash plan" to="cashplan" />}
      {d.money && <Kpi label="Payables due" value={rs(k.payables)} note="Cash plan and wages" to="cashplan" />}
      <Kpi label="Stock alerts" value={k.stockAlerts} note="Run-out forecast" to="stores" tone={k.stockAlerts ? 'warn' : ''} />
      <Kpi label="Workers present today" value={k.present} note={`of ${k.workers} on register`} to="attendance" />
      {d.money && <Kpi label="Contract value" value={rs(k.contractValue)} note="All projects" to="accounts" />}
      {d.money && <Kpi label="Budget left" value={k.budgetVariance === null ? t('Not set') : rs(k.budgetVariance)} note={k.withoutBudget ? `${k.withoutBudget} project(s) have no budget` : 'Budget less spent and committed'} to="accounts" tone={k.budgetVariance < 0 ? 'alert' : ''} />}
      <Kpi label="Open safety alerts" value={k.safetyOpen} note="Incidents and near misses" to="safety" tone={k.safetyOpen ? 'alert' : ''} />
      <Kpi label="Pending approvals" value={k.approvals} note={`${d.approvals.agent} agent · ${d.approvals.attendance} attendance · ${d.approvals.indents} indent`} to="approvals" />
    </div>
    <Ask />
    <div className="split">
      <div className="card"><b>Project portfolio</b>
        {!d.portfolio.length ? <div className="empty" style={{ marginTop: 10 }}>No projects yet.<br /><button style={{ marginTop: 10 }} onClick={() => go(can(['owner']) ? 'command' : 'projects')}>{can(['owner']) ? 'Load practice data or add one' : 'Add a project'}</button></div> :
          <table className="stack"><thead><tr><th>Project</th><th>Progress</th>{d.money && <th>Billed</th>}<th>Status</th></tr></thead>
            <tbody>{d.portfolio.map((p: any) => <tr key={p.id}><td data-label="Project"><b>{p.name}</b></td><td data-label="Progress"><div style={{ minWidth: 90 }}><Progress value={p.progress} /></div></td>{d.money && <td data-label="Billed">{p.billedPct}%</td>}<td data-label="Status"><span className={`tag ${p.state === 'Behind' ? 'risk' : p.state === 'No overdue activity' ? 'good' : 'soon'}`}>{p.state}</span></td></tr>)}</tbody></table>}
      </div>
      <Attention d={d} />
    </div>
  </>;
}

/** Someone building one house: money, progress, material and people. */
export function Homeowner() {
  const [d] = useData<any>('/dashboard');
  if (!d) return <div className="empty" data-loading>Loading your house…</div>;
  const p = d.portfolio[0];
  if (!p) return <><div className="pagehead"><div><h1>My house</h1><p>Start by adding your house as a project.</p></div></div>
    <div className="big"><button onClick={() => go('projects')}><Plus size={28} />Add my house</button><button className="alt" onClick={() => go('command')}><Bot size={28} />Load practice data</button></div></>;
  return <>
    <div className="pagehead"><div><h1>My house</h1><p>{p.name} · {p.site}</p></div></div>
    <div className="card feature"><small>Construction progress</small><strong>{p.progress === null ? '—' : `${p.progress}%`}</strong><div className="bar"><i style={{ width: `${p.progress ?? 0}%` }} /></div><p style={{ margin: '8px 0 0' }}>{p.state}</p></div>
    <div className="kpis">
      <Kpi label="Budget" value={rs(p.value)} note="Agreed value" to="reports" />
      <Kpi label="Spending recorded" value={rs(d.spent)} note="Wages and settled payments" to="cashplan" />
      <Kpi label="Workers present" value={d.kpi.present} note={`of ${d.kpi.workers} on register`} to="attendance" />
      <Kpi label="Waiting for you" value={d.kpi.approvals} note="Approvals" to="approvals" />
    </div>
    <div className="split">
      <div className="card"><b>Materials on site</b>{!d.materials.length ? <p className="hint">No stock entered yet.</p> : d.materials.map((m: any) => <div className="pair" key={m.label}><span>{m.label}</span><span className={m.level === 'ok' ? '' : 'warn'}>{m.onHand} {m.unit}</span></div>)}
        <div className="row" style={{ marginTop: 12 }}><button className="alt small" onClick={() => go('stores')}><Package size={16} /> Stores</button><button className="alt small" onClick={() => go('post')}><HardHat size={16} /> Get workers</button><button className="alt small" onClick={() => go('attendance')}><CalendarCheck size={16} /> Attendance</button></div></div>
      <Attention d={d} />
    </div>
    <Ask />
  </>;
}

export function Worker() {
  const { user, lang, say, t } = useApp(); const act = useAct();
  const [bookings] = useData<any[]>('/rozgar/bookings'); const [jobs] = useData<any[]>('/rozgar/jobs');
  const paid = (bookings ?? []).filter((b) => ['paid', 'closed'].includes(b.state)).reduce((s, b) => s + (b.payment?.amount ?? 0), 0);
  const owed = (bookings ?? []).filter((b) => b.state === 'completed').reduce((s, b) => s + b.job.rate * (b.days ?? 1), 0);
  const next = (bookings ?? []).filter((b) => ['requested', 'applied', 'confirmed', 'started'].includes(b.state)).sort((a, b) => a.job.date.localeCompare(b.job.date))[0];
  const open = (jobs ?? []).filter((j) => !j.mine).length;
  const voice = () => listen(lang, (s) => { const w = s.toLowerCase(); const to = /book|बुक|బుక్/.test(w) ? 'bookings' : /message|sms|संदेश|సందేశ/.test(w) ? 'messages' : 'rozgar'; go(to); say(`Heard: ${s}`); }, say);
  return <>
    <div className="pagehead"><div><h1>{user.name}</h1><p>{user.profile?.skills?.map(t).join(', ')} · {user.profile?.area}</p></div></div>
    <div className="card feature"><small>Money recorded as paid</small><strong>{rs(paid)}</strong><p style={{ margin: 0 }}>{rs(owed)} for completed work not yet paid (estimate from day rate)</p></div>
    <div className="big">
      <button className="gold" onClick={() => go('rozgar')}><Search size={30} />{t('Find work')}<small>{open} open</small></button>
      <button onClick={() => go('bookings')}><Handshake size={30} />{t('My bookings')}</button>
      <button className="alt" onClick={() => go('messages')}><Mail size={30} />{t('Messages')}</button>
      <button className="alt" onClick={voice}><Mic size={30} />{t('Voice')}</button>
      <button className="alt" onClick={() => go('myprofile')}><HardHat size={30} />{t('My work profile')}</button>
      <button className="alt" onClick={() => go('earnings')}><Wallet size={30} />{t('Earnings')}</button>
    </div>
    <div className="card"><b>Next booking</b>{next ? <><p>{next.job.title} · {next.job.date} · ₹{next.job.rate}/day <span className="tag">{next.state}</span></p><button className="alt small" onClick={() => go('bookings')}>View booking</button></> : <p className="hint">No booking yet.</p>}</div>
    <div className="row"><button className="alt" onClick={() => act(() => api('/rozgar/availability', { available: true }), 'You are shown as available')}>{t('I am available')}</button><button className="alt" onClick={() => act(() => api('/rozgar/availability', { available: false }), 'You are hidden from search')}>{t('Not available')}</button><button className="alt" onClick={() => go('labourai')}><Bot size={18} /> {t('Labour assistant')}</button></div>
  </>;
}

/** Homeowners and others who only want to hire, and mastris. */
export function Hirer() {
  const { user, t, lang, say } = useApp();
  const [jobs] = useData<any[]>('/rozgar/jobs'); const [bookings] = useData<any[]>('/rozgar/bookings');
  const mine = (jobs ?? []).filter((j) => j.mine);
  const next = (bookings ?? []).find((b) => ['requested', 'applied', 'confirmed', 'started'].includes(b.state));
  const mastri = user.role === 'mastri';
  return <>
    <div className="pagehead"><div><h1>{mastri ? user.name : 'Find skilled workers'}</h1><p>{mastri ? 'Your team, your work and your requests.' : 'Post your work and manage bookings.'}</p></div></div>
    <div className="row">{mastri && <button onClick={() => go('mastri')}><HardHat size={18} /> {t('Mastri workspace')}</button>}<button className="alt" onClick={() => go('recruit')}><UserSearch size={18} /> {t('Find and Recruit Workforce')}</button></div>
    <div className="big">
      <button className="gold" onClick={() => go('post')}><Megaphone size={30} />{t('Post work')}</button>
      <button onClick={() => go('search')}><UserSearch size={30} />{t('Find workers')}</button>
      <button className="alt" onClick={() => go('bookings')}><Handshake size={30} />{t('My bookings')}</button>
      {mastri ? <button className="alt" onClick={() => go('rozgar')}><Search size={30} />{t('Find work')}</button> : <button className="alt" onClick={() => listen(lang, (s) => { handoff = s; go('labourai'); }, say)}><Mic size={30} />Say what you need</button>}
    </div>
    <div className="card"><b>My open requests</b>{!mine.length && <p className="hint">Nothing posted yet.</p>}{mine.map((j) => <div className="pair" key={j.id}><span>{j.title} · {j.date}</span><span>{j.filled}/{j.positions} filled</span></div>)}</div>
    <div className="card"><b>Next booking or request</b>{next ? <p>{next.job.title} · {next.worker.name} · {next.job.date} <span className="tag">{next.state}</span></p> : <p className="hint">No booking yet.</p>}</div>
    <div className="row"><button className="alt" onClick={() => go('assist')}><Wallet size={18} /> {t('Help register')}</button><button className="alt" onClick={() => go('labourai')}><Bot size={18} /> {t('Labour assistant')}</button></div>
  </>;
}
