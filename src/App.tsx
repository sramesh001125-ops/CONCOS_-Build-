import { useEffect, useRef, useState } from 'react';
import { Menu, ArrowLeft, Bell, Moon, Sun, LogOut, LogIn, Mic, MoreHorizontal } from 'lucide-react';
import { SupplierDesk, Portal } from './portal.tsx';
import { App as Ctx, api, setToken, hasToken, listen, store, SAMPLE, SAMPLE_LANG, useApp } from './ui.tsx';
import { Tour, WhatsNew } from './tour.tsx';
import { VERSION } from '../shared/changelog.ts';
import { LANGS, langOf, setLanguage, translate, type Lang } from './i18n.ts';
import { VIEWS, SCREEN_AGENTS } from './nav.tsx';
import { ScreenAgents } from './agents.tsx';
import { useAutoBackup } from './backup.tsx';
import { GROUPS } from '../shared/catalog.ts';
import { go, AllScreens, Workflow, Modules, Group, Help, SignIn } from './pages.tsx';
import { Landing } from './landing.tsx';
import { Info } from './info.tsx';
import { Enterprise, Homeowner, Worker, Hirer } from './dashboard.tsx';
import { Icon } from './icons.tsx';
import { Logo, Splash } from './brand.tsx';

const path = () => location.hash.replace(/^#\/?/, '');
const STAFF = ['owner', 'manager', 'engineer', 'supervisor', 'storekeeper', 'accountant', 'auditor'];
const TABS: Record<string, string[]> = { staff: ['command', 'approvals', 'projects'], worker: ['rozgar', 'bookings', 'messages'], hire: ['post', 'search', 'bookings'], house: ['stores', 'command', 'approvals'] };
const SHORT: Record<string, string> = { command: 'Agents', approvals: 'Approvals', projects: 'Projects', rozgar: 'Find work', bookings: 'Bookings', messages: 'Messages', post: 'Post work', search: 'Workers', stores: 'Stores' };

/** Global search over the screens this person may open. */
function Jump({ views }: { views: typeof VIEWS }) {
  const { t } = useApp(); const [q, setQ] = useState('');
  const hits = q.trim() ? views.filter((v) => `${v.label} ${translate(v.label)} ${v.help}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : [];
  return <div className="search"><input type="search" aria-label="Search screens" placeholder="Search screens" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) { go(hits[0].id); setQ(''); } if (e.key === 'Escape') setQ(''); }} />
    {hits.length > 0 && <div className="results">{hits.map((v) => <button key={v.id} onClick={() => { go(v.id); setQ(''); }}><Icon id={v.id} size={16} />{t(v.label)}</button>)}</div>}</div>;
}
export default function App() {
  const [lang, setLang] = useState<Lang>(langOf(SAMPLE_LANG || store.get('lang')).code);
  // Screens are written in English; the page translator in i18n.ts replaces the wording.
  const t = (s: string) => s;
  const [theme, setTheme] = useState(store.get('theme') === 'dark' ? 'dark' : 'light');
  const [user, setUser] = useState<any>(null); const [loading, setLoading] = useState(hasToken());
  const [route, setRoute] = useState(path()); const [menu, setMenu] = useState(false); const [narrow, setNarrow] = useState(false); const [msg, setMsg] = useState(''); const [waiting, setWaiting] = useState(0);
  const depth = useRef(0);
  useAutoBackup(user);
  useEffect(() => { if (hasToken()) api('/me').then((r) => setUser({ ...r.user, org: r.org })).catch((e) => { if (e.status === 401) setToken(''); }).finally(() => setLoading(false)); }, []);
  useEffect(() => {
    const onHash = () => { setRoute(path()); setMenu(false); setMsg(''); window.scrollTo(0, 0); };
    const count = () => { depth.current += 1; onHash(); };
    window.addEventListener('hashchange', count);
    return () => window.removeEventListener('hashchange', count);
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => { void setLanguage(lang); }, [lang]);
  useEffect(() => { if (msg) { const id = setTimeout(() => setMsg(''), 6000); return () => clearTimeout(id); } }, [msg]);
  useEffect(() => { if (user) api('/agent/overview').then((o) => setWaiting(o.approvals.length)).catch(() => {}); }, [user?.id, route]);

  const back = () => { if (depth.current > 0) { depth.current -= 2; history.back(); } else go(''); };
  const mine = user ? VIEWS.filter((v) => v.roles.includes(user.role)) : [];
  const [head, arg] = route.split('/');
  const view = VIEWS.find((v) => v.id === head);
  const house = !!user && user.role === 'owner' && String(user.org ?? '').startsWith('House of ');
  const voice = () => listen(lang, (s) => { const hit = mine.find((v) => s.toLowerCase().includes(translate(v.label).toLowerCase())); hit ? go(hit.id) : setMsg(`Heard "${s}". Say a menu name.`); }, setMsg);
  const onIn = async (r: any) => { setToken(r.token); const me = await api('/me'); setUser({ ...me.user, org: me.org }); const next = '#/' + (view && view.roles.includes(me.user.role) ? view.id : ''); if (location.hash !== next) depth.current -= 1; location.replace(next); };
  const signOut = () => { setToken(''); store.set('queue', null); location.hash = ''; location.reload(); };
  const language = <select aria-label="Language" value={lang} onChange={(e) => { setLang(e.target.value as Lang); store.set('lang', e.target.value); }}>{LANGS.map((l) => <option key={l.code} value={l.code} translate="no">{l.name}</option>)}</select>;
  const toggleTheme = () => { const next = theme === 'dark' ? 'light' : 'dark'; setTheme(next); store.set('theme', next === 'dark' ? 'dark' : null); };

  const isPublic = !loading && (head === 'p' || (!user && (route === '' || head === 'info')));
  const sampleBar = SAMPLE && window.self === window.top && <div className="samplebar"><span>Fictional sample data · read only</span><button className="alt small" onClick={() => { location.href = location.pathname; }}>Exit sample</button></div>;

  const page = () => {
    if (loading) return <div className="empty" data-loading>Loading…</div>;
    if (head === 'workflow') return <Workflow />;
    if (head === 'modules') return <Modules />;
    if (head === 'group') return <Group id={arg} />;
    if (head === 'help') return <Help />;
    if (head === 'info') return <Info page={arg} />;
    if (head === 'tour') return <><h1>Walkthrough</h1><Tour /></>;
    if (head === 'whatsnew') return <WhatsNew />;
    if (head === 'screens' && user) return <><h1>All screens</h1><AllScreens /></>;
    if (view) {
      if (!user) return <SignIn start="login" onIn={onIn} />;
      if (!view.roles.includes(user.role)) return <div className="empty">Your role does not have this page.</div>;
      return <><div className="pagehead"><span className="ico"><Icon id={view.id} size={22} /></span><div><h1>{t(view.label)}</h1><p>{view.help}</p></div></div>{view.el}{SCREEN_AGENTS[view.id] && <ScreenAgents key={view.id} ids={SCREEN_AGENTS[view.id]} />}</>;
    }
    if (head === 'signin' && !user) return <SignIn key={arg} start={(arg as any) || 'login'} onIn={onIn} />;
    if (!user) return <SignIn key="choose" start="choose" onIn={onIn} />;
    if (user.role === 'worker') return <Worker />;
    if (['hirer', 'mastri'].includes(user.role)) return <Hirer />;
    if (user.role === 'supplier') return <><h1>{t('Supplier desk')}</h1><SupplierDesk /></>;
    if (['client', 'consultant'].includes(user.role)) return <><h1>{t('Shared projects')}</h1><Portal /></>;
    return house ? <Homeowner /> : <Enterprise />;
  };

  const ctx = { lang, t, user, say: setMsg };
  const toast = msg && <div className="toast" role="status">{msg}</div>;
  if (isPublic) return <Ctx.Provider value={ctx}><Splash />{sampleBar}{head === 'info'
    ? <div className="site"><header className="sitehead"><div className="wrap"><button className="logobtn" onClick={() => go('')}><Logo size={36} /></button><span style={{ flex: 1 }} />{language}<button className="alt" onClick={back}><ArrowLeft size={16} /> {t('Back')}</button></div></header><main><Info page={arg} /></main></div>
    : <Landing section={head === 'p' ? arg : undefined} signedIn={!!user} language={language} />}{toast}</Ctx.Provider>;

  const tabs = user ? TABS[house ? 'house' : STAFF.includes(user.role) ? 'staff' : user.role === 'worker' ? 'worker' : 'hire'].filter((id) => mine.some((v) => v.id === id)) : [];
  const Link = ({ to, icon, label }: { to: string; icon: string; label: string }) => <button className={`navlink ${route === to ? 'on' : ''}`} aria-current={route === to ? 'page' : undefined} onClick={() => { setMenu(false); go(to); }}><Icon id={icon} size={18} />{label}</button>;
  const group = view ? GROUPS.find((g) => g.id === view.group) : head === 'group' ? GROUPS.find((g) => g.id === arg) : undefined;
  const isHome = route === '';

  return <Ctx.Provider value={ctx}>
    <Splash />
    {sampleBar}
    <div className={`appshell ${narrow ? 'narrow' : ''}`}>
      {menu && <div className="shade" onClick={() => setMenu(false)} />}
      <nav className={menu ? 'side open' : 'side'} aria-label={t('Menu')}>
        <button className="logobtn" onClick={() => { setMenu(false); go(''); }}><Logo inverse size={34} sub={false} /></button>
        {user && <p className="who"><span translate="no">{user.name}</span><small>{user.role}{user.org ? ` · ${user.org}` : ''}</small></p>}
        <Link to="" icon="home" label={t('Home')} />
        {user && GROUPS.filter((g) => mine.some((v) => v.group === g.id)).map((g) => <div key={g.id}><p className="navhead">{t(g.name)}</p>{mine.filter((v) => v.group === g.id).map((v) => <Link key={v.id} to={v.id} icon={v.id} label={t(v.label)} />)}</div>)}
        <p className="navhead">BuildCOSE</p>
        <Link to="p/product" icon="home" label="Product page" />
        <Link to="workflow" icon="workflow" label="Work flow" />
        <Link to="modules" icon="modules" label={t('All modules')} />
        <Link to="help" icon="help" label={t('Help and walkthrough')} />
        <Link to="whatsnew" icon="whatsnew" label={`What's new · v${VERSION}`} />
        {user ? <button className="navlink" onClick={signOut}><LogOut size={18} />{t('Sign out')}</button> : <button className="navlink" onClick={() => go('signin/login')}><LogIn size={18} />{t('Sign in')}</button>}
      </nav>
      <div className="content">
        <header className="topbar">
          <button className="alt icon burger" aria-label={t('Menu')} aria-expanded={menu} onClick={() => setMenu(!menu)}><Menu size={20} /></button>
          <button className="alt icon burger collapse" aria-label="Show or hide sidebar" onClick={() => setNarrow(!narrow)}><Menu size={20} /></button>
          <div className="grow">{user ? <span className="ws">{user.org || user.name}<small>{house ? 'home builder' : user.role}</small></span> : <button className="logobtn" onClick={() => go('')}><Logo size={30} sub={false} /></button>}</div>
          {user && <Jump views={mine} />}
          {user && <button className="alt icon themebtn" aria-label="Voice command" onClick={voice}><Mic size={19} /></button>}
          <button className="alt icon themebtn" aria-label={theme === 'dark' ? 'Light theme' : 'Dark theme'} onClick={toggleTheme}>{theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}</button>
          {user && <button className="alt icon" aria-label={`Approvals and notices, ${waiting} waiting`} onClick={() => go('approvals')}><Bell size={19} />{waiting > 0 && <span className="dot">{waiting}</span>}</button>}
          {language}
        </header>
        <main>
          {!isHome && <div className="pagebar"><button className="alt small back" onClick={back}><ArrowLeft size={16} />{t('Back')}</button>
            <nav className="crumbs" aria-label="Breadcrumb"><button onClick={() => go('')}>{t('Home')}</button>{group && <><span>/</span><button onClick={() => go('group/' + group.id)}>{t(group.name)}</button></>}{view && <><span>/</span><span>{t(view.label)}</span></>}</nav></div>}
          {toast}
          <div key={route}>{page()}</div>
          {isHome && user && <p style={{ marginTop: 16 }}><button className="alt" onClick={() => go('screens')}>All screens</button> <button className="alt" onClick={toggleTheme}>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</button></p>}
          {(isHome || head === 'signin') && <p className="demo">Demonstration build: use test data only. Data may be lost when the server restarts.</p>}
        </main>
      </div>
      {user && <nav className="bottomnav" aria-label="Quick">
        <button className={isHome ? 'on' : ''} onClick={() => go('')}><Icon id="home" size={21} />{t('Home')}</button>
        {tabs.map((id) => <button key={id} className={head === id ? 'on' : ''} onClick={() => go(id)}><Icon id={id} size={21} />{t(SHORT[id])}</button>)}
        <button onClick={() => setMenu(true)}><MoreHorizontal size={21} />More</button>
      </nav>}
    </div>
  </Ctx.Provider>;
}
