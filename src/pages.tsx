import { useState } from 'react';
import { useApp, useAct, api, Form } from './ui.tsx';
import { VIEWS } from './nav.tsx';
import { VERSION, CHANGELOG } from '../shared/changelog.ts';
import { MODULES, AGENTS, GROUPS } from '../shared/catalog.ts';
import { profileFields, withSkills } from './rozgar.tsx';

export const go = (path: string) => { location.hash = '/' + path; };

export function Tile({ icon, title, sub, onClick }: { icon: string; title: string; sub?: string; onClick: () => void }) {
  return <button className="tile" onClick={onClick}><span className="ico" aria-hidden="true">{icon}</span><span><b>{title}</b>{sub && <small>{sub}</small>}</span></button>;
}

export function Welcome({ voice }: { voice: () => void }) {
  const { t } = useApp();
  return <>
    <section className="hero"><h1>From Tender to Handover. From Site to Balance Sheet.</h1><p>Run a construction site, or find work and workers.</p></section>
    <h2>{t('What do you want to do?')}</h2>
    <div className="grid">
      <Tile icon="👷" title={t('I want work')} sub="Worker or mastri" onClick={() => go('signin/worker')} />
      <Tile icon="🏠" title={t('I need workers')} sub="Home repairs or any job" onClick={() => go('signin/hirer')} />
      <Tile icon="🧱" title={t('I am building my house')} sub="Stock, workers and spending for one house" onClick={() => go('signin/house')} />
      <Tile icon="🏗️" title={t('I run a construction company')} sub="Projects, wages, buying, accounts" onClick={() => go('signin/company')} />
    </div>
    <div className="card ai"><b>🤖 Agentic by design</b><div>Say a job in plain words. {AGENTS.length} agents read your records, show their sources, and wait for your approval.</div></div>
    <div className="row"><button onClick={() => go('signin/login')}>{t('Enter workspaces')}</button><button className="alt" onClick={() => go('signin/login')}>{t('Sign in')}</button><button className="alt" onClick={voice}>🎤 {t('Voice')}</button></div>
    <div className="grid">
      <div className="card"><h3>What is it</h3>One system for construction work and labour hiring.</div>
      <div className="card"><h3>What can I do</h3>Mark attendance, check wages, buy materials, post work or find work.</div>
      <div className="card"><h3>Where next</h3>Choose a box above, or play the walkthrough.</div>
    </div>
    <div className="grid"><Tile icon="🧭" title="Work flow" sub="Step by step, from tender to handover" onClick={() => go('workflow')} />
      <Tile icon="🗂️" title={t('All modules')} sub={`${MODULES.length} modules and ${AGENTS.length} agents in ${GROUPS.length - 1} work groups`} onClick={() => go('modules')} />
      <Tile icon="📖" title={t('Help and walkthrough')} sub="Auto tour, PDF and how to use" onClick={() => go('help')} />
      <Tile icon="✨" title="What's new" sub={`Version ${VERSION} · ${CHANGELOG[0].date}`} onClick={() => go('whatsnew')} /></div>
  </>;
}

export function Home() {
  const { t, user } = useApp();
  const mine = VIEWS.filter((v) => v.roles.includes(user.role));
  return <>
    <h2>{t('What do you want to do?')}</h2>
    {GROUPS.filter((g) => mine.some((v) => v.group === g.id)).map((g) => <section key={g.id}>
      <h3>{g.icon} {t(g.name)}</h3>
      <div className="grid">{mine.filter((v) => v.group === g.id).map((v) => <Tile key={v.id} icon={v.icon} title={t(v.label)} sub={v.help} onClick={() => go(v.id)} />)}</div>
    </section>)}
  </>;
}

export function Workflow() {
  const { t } = useApp();
  const steps: [string, string, string][] = [['Any time: ask the agents', 'One instruction, many specialists, your approval', 'ai'], ['1. Tender', 'Estimate the work', 'plan'], ['2. Plan', 'Create the project and BOQ', 'plan'], ['3. Hire', 'Find workers or mastris', 'labour'], ['4. Buy', 'Materials and vendors', 'buy'], ['5. Build', 'Attendance and daily report', 'site'], ['6. Pay and bill', 'Wages, bills and accounts', 'money'], ['7. Hand over', 'Client, records and reports', 'handover']];
  return <><h2>Work flow</h2>{steps.map(([title, sub, g]) => <Tile key={title} icon={GROUPS.find((x) => x.id === g)!.icon} title={title} sub={`${sub} · ${t(GROUPS.find((x) => x.id === g)!.name)}`} onClick={() => go('group/' + g)} />)}</>;
}

export function Modules() {
  const { t } = useApp();
  return <><h2>{t('All modules')}</h2><div className="grid">{GROUPS.map((g) => <Tile key={g.id} icon={g.icon} title={t(g.name)} sub={g.modules.length ? `${g.about}. ${g.modules.length} modules, ${g.agents.length} agents` : g.about} onClick={() => go('group/' + g.id)} />)}</div></>;
}

export function Group({ id }: { id: string }) {
  const { t, user } = useApp();
  const g = GROUPS.find((x) => x.id === id);
  if (!g) return <Modules />;
  return <><h2>{g.icon} {t(g.name)}</h2><p>{g.about}</p>
    {!g.modules.length && <div className="grid">{VIEWS.filter((v) => v.group === g.id && (!user || v.roles.includes(user.role))).map((v) => <Tile key={v.id} icon={v.icon} title={t(v.label)} sub={v.help} onClick={() => go(v.id)} />)}</div>}
    {g.modules.length > 0 && <h3>Modules</h3>}
    {g.modules.map((n) => MODULES[n - 1]).map((m) => {
      const view = VIEWS.find((v) => v.id === m.view);
      const allowed = view && (!user || view.roles.includes(user.role));
      return <div className="item" key={m.id}><span>{m.name} <span className={`tag ${m.status}`}>{m.status}</span></span>{allowed && <button className="alt" onClick={() => go(view.id)}>Open</button>}</div>;
    })}
    <h3>Agents in this group</h3>
    {g.agents.map((n) => AGENTS.find((a) => a.id === n)!).map((a) => <div className="item" key={a.id}><span>🤖 {a.name} <span className={`tag ${a.status}`}>{a.status}</span></span></div>)}
    <p><small>Agents check and propose. A person approves.</small></p>
    <button className="alt" onClick={() => go(user ? 'agentmap' : 'signin/login')}>🕸️ See what each agent does</button>
  </>;
}

export function Help() {
  const { t } = useApp();
  return <><h2>{t('Help and walkthrough')}</h2>
    <div className="grid"><Tile icon="▶️" title="Walkthrough" sub="Auto-play for video, or make a PDF" onClick={() => go('tour')} />
      <Tile icon="✨" title="What's new" sub={`Version ${VERSION}`} onClick={() => go('whatsnew')} /></div>
    <div className="card"><h3>Moving around</h3><p>☰ opens the menu. ← Back goes to the last page. Tap the app name to go home. ➕ opens a form.</p></div>
    <div className="card"><h3>Agents</h3><p>Agent command centre → say the job → open each agent → Approve or Reject. Labour: Labour assistant.</p></div>
    <div className="card"><h3>Company</h3><p>Register company → New project → Add worker → Attendance → Wages.</p></div>
    <div className="card"><h3>Stores</h3><p>Team: add a storekeeper → Stores: People and settings → Opening stock → Indent → Receive → Issue → both persons Confirm with their own code.</p></div>
    <div className="card"><h3>Worker</h3><p>Register → Find work → Apply → My bookings → enter start code → confirm money received.</p></div>
    <div className="card"><h3>Hiring someone</h3><p>Register → Post work → Find workers → Request → give start code → Completed → Record payment.</p></div>
  </>;
}

type Mode = 'login' | 'house' | 'company' | 'worker' | 'mastri' | 'hirer';
export function SignIn({ start, onIn }: { start: Mode; onIn: (r: any) => Promise<void> }) {
  const { t } = useApp(); const [mode, setMode] = useState<Mode>(start); const act = useAct();
  const base = [{ k: 'phone', label: 'Mobile' }, { k: 'pin', label: 'PIN (6 digits or more)', type: 'password' as const }];
  const send = (path: string, v: any) => act(async () => onIn(await api(path, v)), 'Welcome');
  return <><h2>{t(mode === 'login' ? 'Sign in' : 'Register')}</h2>
    <p>Already registered? Choose “Sign in”. New here? Choose who you are.</p>
    <div className="chips">{([['login', 'Sign in'], ['worker', 'Worker'], ['mastri', 'Mastri'], ['hirer', 'Homeowner / hirer'], ['house', 'Building my house'], ['company', 'Construction company']] as const).map(([m, l]) => <button key={m} className={mode === m ? '' : 'alt'} onClick={() => setMode(m)}>{t(l)}</button>)}</div>
    <Form key={mode} button={mode === 'login' ? 'Sign in' : 'Register'}
      fields={mode === 'login' ? base : mode === 'house' ? [{ k: 'name', label: 'Name' }, ...base] : mode === 'company' ? [{ k: 'orgName', label: 'Company name' }, { k: 'name', label: 'Name' }, ...base] : [{ k: 'name', label: 'Name' }, ...base, ...(mode === 'hirer' ? [] : profileFields)]}
      onSubmit={(v) => mode === 'login' ? send('/auth/login', v) : mode === 'company' ? send('/auth/register-org', v) : mode === 'house' ? send('/auth/register-org', { ...v, orgName: `House of ${v.name}`.slice(0, 100) }) : send('/auth/register-public', { ...withSkills(v), role: mode })} />
  </>;
}
