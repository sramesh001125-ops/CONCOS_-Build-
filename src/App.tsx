import { useEffect, useRef, useState } from 'react';
import { App as Ctx, api, setToken, hasToken, listen, store, SAMPLE_LANG } from './ui.tsx';
import { Tour, WhatsNew } from './tour.tsx';
import { VERSION } from '../shared/changelog.ts';
import { tr, type Lang } from './i18n.ts';
import { VIEWS, SCREEN_AGENTS } from './nav.tsx';
import { ScreenAgents } from './agents.tsx';
import { useAutoBackup } from './backup.tsx';
import { GROUPS } from '../shared/catalog.ts';
import { go, Welcome, Home, Workflow, Modules, Group, Help, SignIn } from './pages.tsx';

const path = () => location.hash.replace(/^#\/?/, '');

export default function App() {
  const [lang, setLang] = useState<Lang>((SAMPLE_LANG as Lang) || (store.get('lang') as Lang) || 'en'); const t = tr(lang);
  const [user, setUser] = useState<any>(null); const [loading, setLoading] = useState(hasToken());
  const [route, setRoute] = useState(path()); const [menu, setMenu] = useState(false); const [msg, setMsg] = useState('');
  const depth = useRef(0);
  useAutoBackup(user);
  useEffect(() => { if (hasToken()) api('/me').then((r) => setUser({ ...r.user, org: r.org })).catch((e) => { if (e.status === 401) setToken(''); }).finally(() => setLoading(false)); }, []);
  useEffect(() => {
    const onHash = () => { setRoute(path()); setMenu(false); setMsg(''); window.scrollTo(0, 0); };
    const count = () => { depth.current += 1; onHash(); };
    window.addEventListener('hashchange', count);
    return () => window.removeEventListener('hashchange', count);
  }, []);
  useEffect(() => { if (msg) { const id = setTimeout(() => setMsg(''), 6000); return () => clearTimeout(id); } }, [msg]);

  const back = () => { if (depth.current > 0) { depth.current -= 2; history.back(); } else go(''); };
  const mine = user ? VIEWS.filter((v) => v.roles.includes(user.role)) : [];
  const [head, arg] = route.split('/');
  const view = VIEWS.find((v) => v.id === head);
  const voice = () => listen(lang, (s) => { const hit = mine.find((v) => s.toLowerCase().includes(t(v.label).toLowerCase())); hit ? go(hit.id) : setMsg(user ? `Heard "${s}". Say a menu name.` : 'Sign in first.'); }, setMsg);
  const onIn = async (r: any) => { setToken(r.token); const me = await api('/me'); setUser({ ...me.user, org: me.org }); const next = '#/' + (view && view.roles.includes(me.user.role) ? view.id : ''); if (location.hash !== next) depth.current -= 1; location.replace(next); };
  const signOut = () => { setToken(''); store.set('queue', null); location.hash = ''; location.reload(); };

  const page = () => {
    if (loading) return <p>Loading...</p>;
    if (head === 'workflow') return <Workflow />;
    if (head === 'modules') return <Modules />;
    if (head === 'group') return <Group id={arg} />;
    if (head === 'help') return <Help />;
    if (head === 'tour') return <><h2>Walkthrough</h2><Tour /></>;
    if (head === 'whatsnew') return <WhatsNew />;
    if (view) {
      if (!user) return <SignIn start="login" onIn={onIn} />;
      if (!view.roles.includes(user.role)) return <p className="card">Your role does not have this page.</p>;
      return <><h2>{view.icon} {t(view.label)}</h2><p className="hint">{view.help}</p>{view.el}{SCREEN_AGENTS[view.id] && <ScreenAgents key={view.id} ids={SCREEN_AGENTS[view.id]} />}</>;
    }
    if (head === 'signin' && !user) return <SignIn key={arg} start={(arg as any) || 'login'} onIn={onIn} />;
    return user ? <Home /> : <Welcome voice={voice} />;
  };

  const Link = ({ to, icon, label }: { to: string; icon: string; label: string }) => <button className={`navlink ${route === to ? 'on' : ''}`} onClick={() => { setMenu(false); go(to); }}><span aria-hidden="true">{icon}</span> {label}</button>;
  const isHome = route === '';

  return <Ctx.Provider value={{ lang, t, user, say: setMsg }}>
    <header>
      <button className="burger" aria-label={t('Menu')} aria-expanded={menu} onClick={() => setMenu(!menu)}>☰</button>
      <b onClick={() => go('')}>🏗️ BuildCOSE</b>
      <select aria-label="Language" value={lang} onChange={(e) => { setLang(e.target.value as Lang); store.set('lang', e.target.value); }}><option value="en">English</option><option value="hi">हिन्दी</option><option value="te">తెలుగు</option></select>
    </header>
    <div className="shell">
      {menu && <div className="shade" onClick={() => setMenu(false)} />}
      <nav className={menu ? 'side open' : 'side'} aria-label={t('Menu')}>
        {user && <p className="who">{user.name}<br /><small>{user.role}{user.org ? ` · ${user.org}` : ''}</small></p>}
        <Link to="" icon="🏠" label={t('Home')} />
        {user && GROUPS.filter((g) => mine.some((v) => v.group === g.id)).map((g) => <div key={g.id}><p className="navhead">{t(g.name)}</p>{mine.filter((v) => v.group === g.id).map((v) => <Link key={v.id} to={v.id} icon={v.icon} label={t(v.label)} />)}</div>)}
        <p className="navhead">BuildCOSE</p>
        <Link to="workflow" icon="🧭" label="Work flow" />
        <Link to="modules" icon="🗂️" label={t('All modules')} />
        <Link to="help" icon="📖" label={t('Help and walkthrough')} />
        <Link to="whatsnew" icon="✨" label={`What's new · v${VERSION}`} />
        {user ? <button className="navlink" onClick={signOut}>🚪 {t('Sign out')}</button> : <Link to="signin/login" icon="🔑" label={t('Sign in')} />}
      </nav>
      <main>
        {!isHome && <button className="back" onClick={back}>← {t('Back')}</button>}
        {msg && <div className="toast" role="status">{msg}</div>}
        <div key={route}>{page()}</div>
        {(isHome || head === 'signin') && <p className="demo">Demo build: use test data only. Data may be lost when the server restarts.</p>}
      </main>
    </div>
  </Ctx.Provider>;
}
