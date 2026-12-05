import { useState } from 'react';
import { ArrowRight, PlayCircle, Download, Sparkles, Volume2 } from 'lucide-react';
import { useApp, useAct, api, Form, store } from './ui.tsx';
import { VIEWS } from './nav.tsx';
import { Icon } from './icons.tsx';
import { Mark, chime } from './brand.tsx';
import { VERSION } from '../shared/changelog.ts';
import { MODULES, AGENTS, GROUPS } from '../shared/catalog.ts';
import { profileFields, withSkills } from './rozgar.tsx';
import { STAKEHOLDERS, READY_PDF } from './landing.tsx';

export const go = (path: string) => { location.hash = '/' + path; };

export function Tile({ icon, title, sub, onClick }: { icon: string; title: string; sub?: string; onClick: () => void }) {
  return <button className="tile" onClick={onClick}><span className="ico"><Icon id={icon} /></span><span><b>{title}</b>{sub && <small>{sub}</small>}</span></button>;
}

/** Every screen a person may open, by group. */
export function AllScreens() {
  const { t, user } = useApp();
  const mine = VIEWS.filter((v) => v.roles.includes(user.role));
  return <>{GROUPS.filter((g) => mine.some((v) => v.group === g.id)).map((g) => <section key={g.id}>
    <h3>{t(g.name)}</h3>
    <div className="grid">{mine.filter((v) => v.group === g.id).map((v) => <Tile key={v.id} icon={v.id} title={t(v.label)} sub={v.help} onClick={() => go(v.id)} />)}</div>
  </section>)}</>;
}

export function Workflow() {
  const { t } = useApp();
  const steps: [string, string, string][] = [['Any time: ask the agents', 'One instruction, many specialists, your approval', 'ai'], ['1. Tender', 'Estimate the work', 'plan'], ['2. Plan', 'Create the project and BOQ', 'plan'], ['3. Hire', 'Find workers or mastris', 'labour'], ['4. Buy', 'Materials and vendors', 'buy'], ['5. Build', 'Attendance and daily report', 'site'], ['6. Pay and bill', 'Wages, bills and accounts', 'money'], ['7. Hand over', 'Client, records and reports', 'handover']];
  return <><h1>Work flow</h1>{steps.map(([title, sub, g]) => <Tile key={title} icon={'g:' + g} title={title} sub={`${sub} · ${t(GROUPS.find((x) => x.id === g)!.name)}`} onClick={() => go('group/' + g)} />)}</>;
}

export function Modules() {
  const { t } = useApp();
  return <><h1>{t('All modules')}</h1><div className="grid">{GROUPS.map((g) => <Tile key={g.id} icon={'g:' + g.id} title={t(g.name)} sub={g.modules.length ? `${g.about}. ${g.modules.length} modules, ${g.agents.length} agents` : g.about} onClick={() => go('group/' + g.id)} />)}</div></>;
}

export function Group({ id }: { id: string }) {
  const { t, user } = useApp();
  const g = GROUPS.find((x) => x.id === id);
  if (!g) return <Modules />;
  return <><h1>{t(g.name)}</h1><p className="hint">{g.about}</p>
    {!g.modules.length && <div className="grid">{VIEWS.filter((v) => v.group === g.id && (!user || v.roles.includes(user.role))).map((v) => <Tile key={v.id} icon={v.id} title={t(v.label)} sub={v.help} onClick={() => go(v.id)} />)}</div>}
    {g.modules.length > 0 && <h3>Modules</h3>}
    {g.modules.map((n) => MODULES[n - 1]).map((m) => {
      const view = VIEWS.find((v) => v.id === m.view);
      const allowed = view && (!user || view.roles.includes(user.role));
      return <div className="item" key={m.id}><span>{m.name} <span className={`tag ${m.status}`}>{m.status}</span></span>{allowed && <button className="alt small" onClick={() => go(view.id)}>Open</button>}</div>;
    })}
    <h3>Agents in this group</h3>
    {g.agents.map((n) => AGENTS.find((a) => a.id === n)!).map((a) => <div className="item" key={a.id}><span>{a.name} <span className={`tag ${a.status}`}>{a.status}</span></span></div>)}
    <p><small>Agents check and propose. A person approves.</small></p>
    <button className="alt" onClick={() => go(user ? 'agentmap' : 'signin/login')}>See what each agent does</button>
  </>;
}

export function Help() {
  const { t } = useApp();
  const [sound, setSound] = useState(store.get('sound') === 'on');
  return <><h1>{t('Help and walkthrough')}</h1>
    <div className="grid">
      <a className="button gold" href={READY_PDF} download><Download size={20} /> Download walkthrough (PDF)</a>
      <button className="tile" onClick={() => go('tour')}><span className="ico"><PlayCircle size={20} /></span><span><b>Walkthrough</b><small>Make a fresh PDF, or play a slideshow</small></span></button>
      <button className="tile" onClick={() => go('whatsnew')}><span className="ico"><Sparkles size={20} /></span><span><b>What's new</b><small>Version {VERSION}</small></span></button>
    </div>
    <div className="card"><h4>Moving around</h4><p>The menu is on the left on a computer. On a phone use the bar at the bottom, or the menu button. Back returns to the last page.</p></div>
    <div className="card"><h4>Agents</h4><p>Agent command centre → say the job → open each agent → Approve or Reject. For labour use the Labour assistant.</p></div>
    <div className="card"><h4>Company</h4><p>Register company → New project → Add worker → Attendance → Wages.</p></div>
    <div className="card"><h4>Stores</h4><p>Team: add a storekeeper → Stores: People and settings → Opening stock → Indent → Receive → Issue → both persons Confirm with their own code.</p></div>
    <div className="card"><h4>Worker</h4><p>Register → Find work → Apply → My bookings → enter start code → confirm money received.</p></div>
    <div className="card"><h4>Hiring someone</h4><p>Register → Post work → Find workers → Request → give start code → Completed → Record payment.</p></div>
    <div className="card"><h4>Start-up sound</h4>
      <label className="check"><input type="checkbox" checked={sound} onChange={(e) => { setSound(e.target.checked); store.set('sound', e.target.checked ? 'on' : null); if (e.target.checked) chime(); }} /> Play a soft sound when the app opens (off unless you tick this; some browsers block it)</label>
      <button className="alt small" onClick={chime}><Volume2 size={16} /> Listen</button></div>
  </>;
}

type Mode = 'choose' | 'login' | 'house' | 'company' | 'worker' | 'mastri' | 'hirer' | 'supplier' | 'client' | 'consultant';
const ROLE_NAMES: [Mode, string][] = [['company', 'Construction company'], ['worker', 'Worker'], ['mastri', 'Mastri'], ['hirer', 'Homeowner / hirer'], ['supplier', 'Supplier or equipment vendor'], ['client', 'Client'], ['consultant', 'Engineer, architect or consultant'], ['house', 'Building my house']];
export function SignIn({ start, onIn }: { start: Mode; onIn: (r: any) => Promise<void> }) {
  const { t } = useApp(); const [mode, setMode] = useState<Mode>(start); const act = useAct();
  const base = [{ k: 'phone', label: 'Mobile' }, { k: 'pin', label: 'PIN (6 digits or more)', type: 'password' as const }];
  const send = (path: string, v: any) => act(async () => onIn(await api(path, v)), 'Welcome');
  if (mode === 'choose') return <div className="auth">
    <h1>Choose your role</h1><p className="hint">Register for the workspace you need.</p>
    <div className="grid">{STAKEHOLDERS.map((s) => <button key={s.title} className="tile" onClick={() => s.to.startsWith('signin/') ? setMode(s.to.slice(7) as Mode) : go(s.to)}>
      <span className="ico"><s.icon size={20} aria-hidden="true" /></span><span><b>{t(s.title)}</b>{s.preview && <small><span className="tag soon">{s.preview}</span></small>}</span></button>)}
      <button className="tile" onClick={() => setMode('mastri')}><span className="ico"><Icon id="assist" /></span><span><b>{t('Mastri')}</b><small>Lead a team of workers</small></span></button></div>
    <button className="link" onClick={() => setMode('login')}>Already registered? Sign in <ArrowRight size={16} /></button>
  </div>;
  const login = mode === 'login';
  return <div className="auth">
    <div style={{ textAlign: 'center', marginBottom: 14 }}><Mark size={52} /></div>
    <h1>{login ? 'Welcome back' : t('Register')}</h1>
    <p className="hint">{login ? 'Sign in to your workspace.' : `Registering as: ${t(ROLE_NAMES.find(([m]) => m === mode)?.[1] ?? '')}`}</p>
    <Form key={mode} button={login ? 'Sign in' : 'Register'}
      fields={login ? base : mode === 'house' ? [{ k: 'name', label: 'Name' }, ...base] : mode === 'company' ? [{ k: 'orgName', label: 'Company name' }, { k: 'name', label: 'Name' }, ...base] : [{ k: 'name', label: 'Name' }, ...base, ...(['worker', 'mastri'].includes(mode) ? profileFields : [])]}
      onSubmit={(v) => login ? send('/auth/login', v) : mode === 'company' ? send('/auth/register-org', v) : mode === 'house' ? send('/auth/register-org', { ...v, orgName: `House of ${v.name}`.slice(0, 100) }) : send('/auth/register-public', { ...withSkills(v), role: mode })} />
    {login ? <><details><summary>{t('Forgot your PIN?')}</summary><p className="hint">{t('Use the recovery code you saved earlier. Company staff can also ask their owner to set a new PIN. There is no SMS reset.')}</p>
      <Form button="Set a new PIN" fields={[{ k: 'phone', label: 'Mobile' }, { k: 'code', label: 'Recovery code' }, { k: 'pin', label: 'New PIN (6 digits or more)', type: 'password' }]} onSubmit={(v) => send('/auth/recover', v)} /></details><button className="alt" onClick={() => setMode('choose')}>New to BuildCOSE? Create an account</button></>
      : <div className="row"><button className="alt" onClick={() => setMode('choose')}>Choose another role</button><button className="alt" onClick={() => setMode('login')}>{t('Sign in')}</button></div>}
  </div>;
}
