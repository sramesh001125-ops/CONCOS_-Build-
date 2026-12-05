import { useEffect, useState } from 'react';
import { App as Ctx, api, setToken, hasToken, useAct, Form, listen, store } from './ui.tsx';
import { tr, type Lang } from './i18n.ts';
import { MODULES, AGENTS, PHASES } from '../shared/catalog.ts';
import { downloadGuide, VERSION } from './guide.ts';
import { Projects, Boq, Workers, Attendance, Wages, Dpr, Team, Audit } from './construction.tsx';
import { Procure, Finance, Agents } from './operations.tsx';
import { FindWork, PostWork, FindWorkers, Bookings, Messages, Assist, profileFields, withSkills } from './rozgar.tsx';

type View = { id: string; label: string; roles: string[]; el: React.ReactNode };
const staff = ['owner', 'manager', 'engineer', 'supervisor', 'storekeeper', 'accountant', 'auditor'];
const hire = ['owner', 'manager', 'supervisor', 'hirer', 'mastri'];
const VIEWS: View[] = [
  { id: 'projects', label: 'Projects', roles: staff, el: <Projects /> },
  { id: 'boq', label: 'BOQ', roles: staff, el: <Boq /> },
  { id: 'workers', label: 'Workers', roles: staff, el: <Workers /> },
  { id: 'attendance', label: 'Attendance', roles: ['owner', 'manager', 'supervisor', 'engineer', 'auditor'], el: <Attendance /> },
  { id: 'wages', label: 'Wages', roles: ['owner', 'manager', 'accountant', 'auditor', 'supervisor'], el: <Wages /> },
  { id: 'dpr', label: 'Daily report', roles: ['owner', 'manager', 'engineer', 'supervisor'], el: <Dpr /> },
  { id: 'procure', label: 'Procurement', roles: ['owner', 'manager', 'engineer', 'storekeeper', 'accountant'], el: <Procure /> },
  { id: 'finance', label: 'Finance', roles: ['owner', 'accountant', 'auditor'], el: <Finance /> },
  { id: 'agents', label: 'Agents', roles: staff, el: <Agents /> },
  { id: 'rozgar', label: 'Find work', roles: ['worker', 'mastri'], el: <FindWork /> },
  { id: 'post', label: 'Post work', roles: hire, el: <PostWork /> },
  { id: 'search', label: 'Find workers', roles: hire, el: <FindWorkers /> },
  { id: 'bookings', label: 'My bookings', roles: [...hire, 'worker'], el: <Bookings /> },
  { id: 'messages', label: 'Messages', roles: [...hire, 'worker'], el: <Messages /> },
  { id: 'assist', label: 'Help register', roles: hire, el: <Assist /> },
  { id: 'team', label: 'Team', roles: ['owner'], el: <Team /> },
  { id: 'audit', label: 'Audit log', roles: ['owner', 'auditor'], el: <Audit /> },
];

function SignIn({ onIn, t }: { onIn: (r: any) => void; t: (s: string) => string }) {
  const [mode, setMode] = useState<'login' | 'company' | 'worker' | 'mastri' | 'hirer'>('login'); const act = useAct();
  const base = [{ k: 'phone', label: 'Mobile' }, { k: 'pin', label: 'PIN (6 digits or more)', type: 'password' as const }];
  const send = (path: string, v: any) => act(async () => onIn(await api(path, v)), 'Welcome');
  return <>
    <div className="tabs">{([['login', 'Sign in'], ['company', 'Construction company'], ['worker', 'Worker'], ['mastri', 'Mastri'], ['hirer', 'Homeowner / hirer']] as const).map(([m, l]) => <button key={m} className={mode === m ? '' : 'alt'} onClick={() => setMode(m)}>{t(l)}</button>)}</div>
    <Form key={mode} button={mode === 'login' ? 'Sign in' : 'Register'}
      fields={mode === 'login' ? base : mode === 'company' ? [{ k: 'orgName', label: 'Company name' }, { k: 'name', label: 'Name' }, ...base] : [{ k: 'name', label: 'Name' }, ...base, ...(mode === 'hirer' ? [] : profileFields)]}
      onSubmit={(v) => mode === 'login' ? send('/auth/login', v) : mode === 'company' ? send('/auth/register-org', v) : send('/auth/register-public', { ...withSkills(v), role: mode })} />
  </>;
}

function Landing({ open, t, voice }: { open: (v?: string) => void; t: (s: string) => string; voice: () => void }) {
  return <>
    <h1>From Tender to Handover. From Site to Balance Sheet.</h1>
    <p>One construction operating system for a single house or many projects, with a built-in work exchange for labour.</p>
    <div className="row"><button onClick={() => open()}>{t('Enter workspaces')}</button><button className="alt" onClick={() => open('signin')}>{t('Sign in')}</button><button className="alt" onClick={voice}>🎤 {t('Voice')}</button><button className="alt" onClick={downloadGuide}>Guide PDF v{VERSION}</button></div>
    <div className="grid" style={{ marginTop: 14 }}>
      <div className="card"><h3>What is it</h3>Projects, BOQ, attendance, wages, procurement, money and labour hiring in one place.</div>
      <div className="card"><h3>What can I do</h3>Run a site, check wages, compare bids, post work, find workers or find work.</div>
      <div className="card"><h3>Where next</h3>Companies register and create a project. Workers register and look for work.</div>
    </div>
    <h2>Workflow by phase</h2>
    <div className="grid">{PHASES.map((p) => { const first = MODULES.find((m) => m.phase === p && m.view); return <div className="card" key={p}><h3>{p}</h3><p>{MODULES.filter((m) => m.phase === p).map((m) => m.name).join(', ')}</p>{first && <button onClick={() => open(first.view)}>Open workspace</button>}</div>; })}</div>
    <h2>All workspaces ({MODULES.length})</h2>
    <div className="grid">{MODULES.map((m) => <div className="card" key={m.id}>{m.id}. {m.name} <span className={`tag ${m.status}`}>{m.status}</span>{m.view && <div><button className="alt" onClick={() => open(m.view)}>Open</button></div>}</div>)}</div>
    <h2>Agents ({AGENTS.length})</h2>
    <p>Owner → Managing agent → Engineering, Operations and Finance → Independent audit → Human approval.</p>
    <div className="grid">{AGENTS.map((a) => <div className="card" key={a.id}>{a.id}. {a.name}<br /><small>{a.team}</small> <span className={`tag ${a.status}`}>{a.status}</span></div>)}</div>
  </>;
}

export default function App() {
  const [lang, setLang] = useState<Lang>((store.get('lang') as Lang) || 'en'); const t = tr(lang);
  const [user, setUser] = useState<any>(null); const [view, setView] = useState('home'); const [msg, setMsg] = useState('');
  useEffect(() => { if (hasToken()) api('/me').then((r) => setUser({ ...r.user, org: r.org })).catch((e) => { if (e.status === 401) setToken(''); }); }, []);
  useEffect(() => { if (msg) { const id = setTimeout(() => setMsg(''), 6000); return () => clearTimeout(id); } }, [msg]);
  const mine = user ? VIEWS.filter((v) => v.roles.includes(user.role)) : [];
  const open = (v?: string) => {
    if (!user) return setView('signin');
    const target = mine.find((x) => x.id === v) ?? mine[0];
    if (v && v !== 'signin' && target.id !== v) setMsg('Your role does not have this workspace.');
    setView(target.id);
  };
  const voice = () => listen(lang, (s) => { const hit = mine.find((v) => s.toLowerCase().includes(t(v.label).toLowerCase())); hit ? setView(hit.id) : setMsg(user ? `Heard "${s}". Say a workspace name.` : 'Sign in first.'); }, setMsg);
  const onIn = async (r: any) => { setToken(r.token); const me = await api('/me'); setUser({ ...me.user, org: me.org }); setView(VIEWS.find((v) => v.roles.includes(me.user.role))!.id); };
  const current = mine.find((v) => v.id === view);
  return <Ctx.Provider value={{ lang, t, user, say: setMsg }}>
    <header><b onClick={() => setView('home')}>🏗️ RaMYOS BuildCOSE</b>
      <select aria-label="Language" value={lang} onChange={(e) => { setLang(e.target.value as Lang); store.set('lang', e.target.value); }}><option value="en">English</option><option value="hi">हिन्दी</option><option value="te">తెలుగు</option></select>
      {user && <><span>{user.name} ({user.role})</span><button className="alt" onClick={() => { setToken(''); store.set('queue', null); location.reload(); }}>{t('Sign out')}</button></>}
    </header>
    <main>
      <p className="msg">Demo build: use test data only. Data may be lost when the server restarts on cloud hosting.</p>
      {msg && <div className="msg" role="status" style={{ position: 'sticky', top: 6, border: '1px solid var(--brand)' }}>{msg}</div>}
      {current && <><div className="tabs">{mine.map((v) => <button key={v.id} className={v.id === view ? '' : 'alt'} onClick={() => setView(v.id)}>{t(v.label)}</button>)}</div><h2>{t(current.label)}</h2><div key={view}>{current.el}</div></>}
      {view === 'signin' && !user && <SignIn onIn={onIn} t={t} />}
      {view === 'home' && <Landing open={open} t={t} voice={voice} />}
    </main>
  </Ctx.Provider>;
}
