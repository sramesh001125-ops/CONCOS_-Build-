// The public face: what BuildCOSE is, who it serves and what works today. Statuses come from the module list.
import { useEffect, useState } from 'react';
import { ArrowRight, Building2, HardHat, Users, House, Truck, DraftingCompass, Menu, X, Mic, UsersRound, FileSearch, UserCheck, ShieldCheck, History, PlayCircle, Download, FolderOpen, BookOpen, Handshake } from 'lucide-react';
import { useApp } from './ui.tsx';
import { Logo } from './brand.tsx';
import { MODULES, AGENTS, GROUPS, DIVISIONS } from '../shared/catalog.ts';
import { VERSION } from '../shared/changelog.ts';

const go = (path: string) => { location.hash = '/' + path; };
export const READY_PDF = `/walkthrough/BuildCOSE_Walkthrough_v${VERSION}.pdf`;
export const openSample = () => { location.href = `${location.pathname}?tour=owner`; };
export const SECTIONS: [string, string][] = [['product', 'Product'], ['solutions', 'Solutions'], ['agents', 'AI Agents'], ['how', 'How It Works'], ['about', 'About']];

export const STAKEHOLDERS: { icon: typeof Building2; title: string; text: string; cta: string; to: string; preview?: string }[] = [
  { icon: Building2, title: 'Construction Companies and Contractors', text: 'Manage projects, tenders, workforce, procurement and finance.', cta: 'Manage my business', to: 'signin/company' },
  { icon: HardHat, title: 'Workers and Mastris', text: 'Find work, manage bookings, attendance and earnings.', cta: 'Find work', to: 'signin/worker' },
  { icon: Users, title: 'Individual Employers and Hirers', text: 'Find and engage skilled construction workers.', cta: 'Hire workers', to: 'signin/hirer' },
  { icon: House, title: 'Individual Home Builders', text: 'Manage budget, materials, labour and construction progress.', cta: 'Start building', to: 'signin/house' },
  { icon: Truck, title: 'Suppliers and Equipment Vendors', text: 'Catalogue, enquiries, quotations, orders and delivery notes. Suppliers are not verified by BuildCOSE.', cta: 'Open supplier desk', to: 'signin/supplier' },
  { icon: DraftingCompass, title: 'Engineers, Architects and Consultants', text: 'Drawings, queries and remarks for the projects a company shares with you.', cta: 'Register as consultant', to: 'signin/consultant' },
  { icon: Handshake, title: 'Clients', text: 'Progress, daily reports and certified bills for your project, once the company shares it.', cta: 'Client sign-up', to: 'signin/client' },
];

const LIFE: [string, string, number[], string][] = [
  ['Tender', 'Record enquiries and prepare tenders with margin and deposit.', [2, 3], 'plan'],
  ['Estimate', 'Bill of quantities by section, with Excel import and export.', [5], 'plan'],
  ['Plan', 'Projects, activities with dates, drawings, questions and approvals.', [4, 6, 7, 8], 'plan'],
  ['Hire', 'Worker register and the labour exchange.', [9, 12], 'labour'],
  ['Procure', 'Vendor checks, quotations, purchase orders, work orders and stores.', [13, 14, 15, 16], 'buy'],
  ['Build', 'Attendance, daily report, equipment, quality and safety.', [10, 17, 18, 19, 20], 'site'],
  ['Measure', 'Work done to date, for running account bills.', [21], 'money'],
  ['Bill', 'Wages, books, cash flow, profit and tax records.', [11, 24, 25, 26, 28], 'money'],
  ['Audit', 'Who did what, compliance expiry and independent checks.', [27, 30], 'admin'],
  ['Handover', 'Handover list, client view and reports.', [23, 29], 'handover'],
  ['Maintain', 'After-handover maintenance is not built yet.', [], 'handover'],
];

const CAPS: [string, number[], string][] = [
  ['Project planning and control', [4, 6], 'Activities, progress and overdue checks.'], ['BOQ and estimation', [3, 5], 'Tender estimates and quantities.'],
  ['Labour and workforce management', [9, 10, 11, 12], 'Register, attendance, wages and hiring.'], ['Procurement and inventory', [14, 15, 16], 'Vendors, orders, stock and run-out forecast.'],
  ['Contracts and billing', [13, 21, 22], 'Work orders, running bills and change orders.'], ['Accounts, cost management and cash flow', [24, 25, 28], 'Double-entry books, receivables, payables, budget against actual, profit, trial balance and balance sheet.'],
  ['Tax records and accounting audit', [26], 'GST and TDS at the percentages you type, with accounting checks. Not a statutory filing tool.'], ['Quality, safety and compliance', [19, 20, 27], 'Defects, incidents, licences and expiry.'],
];
const statusOf = (ids: number[]) => (!ids.length ? 'Planned' : ids.every((n) => MODULES[n - 1].status === 'Working') ? 'Working' : 'Preview');

/** Residential, commercial and infrastructure, drawn as a light blueprint. */
export function Skyline() {
  return <svg viewBox="0 0 440 240" role="img" aria-label="A house, a commercial building and a bridge with a crane">
    <defs><pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#fff" strokeOpacity=".07" /></pattern></defs>
    <rect width="440" height="240" rx="10" fill="url(#grid)" />
    <g stroke="#9bb9e4" strokeWidth="1.4" fill="#2c4a73">
      <path d="M26 200v-62l46-36 46 36v62z" /><path d="M18 144l54-44 54 44" fill="none" stroke="#fff" strokeWidth="2.5" />
      <path d="M152 200V62h90v138z" /><path d="M152 85h90M152 108h90M152 131h90M152 154h90M152 177h90M182 62v138M212 62v138" fill="none" strokeWidth=".8" />
      <path d="M270 176h150v10H270zM288 186v14M345 186v14M402 186v14" /><path d="M270 176q37-46 75 0q37-46 75 0" fill="none" />
    </g>
    <g stroke="#E8BD72" strokeWidth="2" fill="none"><path d="M262 200V34h12v166M262 46l12 14-12 14 12 14-12 14 12 14-12 14M232 34h150M268 34l0-16 104 16M268 18l-36 16M360 34v36M352 70h16v12h-16z" /></g>
    <g fill="#E8BD72"><path d="M44 146h18v18H44zM84 146h18v18H84z" /></g><path d="M62 200v-28h20v28" fill="#192E4C" stroke="#9bb9e4" />
    <path d="M10 200h420" stroke="#fff" strokeOpacity=".6" />
    <g fill="#c3d0e4" fontSize="10" letterSpacing="1.5" textAnchor="middle" fontFamily="Inter, sans-serif"><text x="72" y="220">RESIDENTIAL</text><text x="197" y="220">COMMERCIAL</text><text x="345" y="220">INFRASTRUCTURE</text></g>
  </svg>;
}

export function Landing({ section, signedIn, language }: { section?: string; signedIn: boolean; language: React.ReactNode }) {
  const { t } = useApp();
  const [menu, setMenu] = useState(false); const [life, setLife] = useState(0); const [team, setTeam] = useState('Engineering');
  const jump = (id: string) => { setMenu(false); document.getElementById('s-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  useEffect(() => { if (section) jump(section); }, [section]);
  const nav = <>{SECTIONS.map(([id, label]) => <button key={id} onClick={() => jump(id)}>{t(label)}</button>)}<button onClick={() => go('help')}>{t('Help')}</button></>;
  const step = LIFE[life];
  return <main className="site" style={{ padding: 0, maxWidth: 'none' }}>
    <header className="sitehead">
      <div className="wrap">
        <button className="logobtn" onClick={() => { go(''); jump('hero'); }} aria-label="BuildCOSE home"><Logo size={36} /></button>
        <nav aria-label="Site">{nav}</nav><span className="spacer" />
        {language}
        <button className="alt wide" onClick={() => go(signedIn ? '' : 'signin/login')}>{t(signedIn ? 'My workspace' : 'Sign in')}</button>
        <button className="gold wide" onClick={() => go(signedIn ? '' : 'signin/choose')}>{t('Get Started')}</button>
        <button className="alt icon menubtn" aria-label={t('Menu')} aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X size={20} /> : <Menu size={20} />}</button>
      </div>
      {menu && <div className="mobmenu">{nav}<button onClick={() => go(signedIn ? '' : 'signin/login')}>{t(signedIn ? 'My workspace' : 'Sign in')}</button><button className="gold" onClick={() => go(signedIn ? '' : 'signin/choose')}>{t('Get Started')}</button></div>}
    </header>

    <section className="herob" id="s-hero"><div className="wrap">
      <div>
        <span className="eyebrow">{t('A RaMYOS Initiative')}</span>
        <h1>{t('Comprehensive Integrated Construction Operating System & Employment Platform')}</h1>
        <p className="tagline">{t('From Tender to Handover. From Site to Balance Sheet.')}</p>
        <p>{t('Connecting construction companies, contractors, engineers, architects, suppliers, homeowners and skilled workers through one intelligent digital ecosystem.')}</p>
        <div className="row"><button className="gold" onClick={() => jump('solutions')}>{t('Explore BuildCOSE')} <ArrowRight size={18} /></button>
          <button className="ghost" onClick={() => go(signedIn ? '' : 'signin/choose')}>{t('Get Started')}</button>
          <button className="ghost" onClick={() => jump('demo')}><PlayCircle size={18} /> {t('Watch the product demonstration')}</button></div>
      </div>
      <figure><Skyline /></figure>
    </div></section>

    <section className="band" id="s-solutions"><div className="wrap">
      <h2>{t('One Platform. Every Stakeholder.')}</h2><p className="lead">{t('Choose how you want to use BuildCOSE.')}</p>
      <div className="stake">{STAKEHOLDERS.map((s) => <div className="card" key={s.title}>
        <span className="ico"><s.icon size={22} aria-hidden="true" /></span>
        <h3>{t(s.title)} {s.preview && <span className={`tag ${s.preview === 'Preview' ? 'Preview' : 'soon'}`}>{s.preview}</span>}</h3>
        <p>{t(s.text)}</p>
        <button className="link" onClick={() => go(s.to)}>{t(s.cta)} <ArrowRight size={16} /></button>
      </div>)}</div>
    </div></section>

    <section className="band white" id="s-how"><div className="wrap">
      <h2>One connected construction lifecycle</h2><p className="lead">Tap a stage to see what it does and what works today.</p>
      <div className="life">{LIFE.map(([name], i) => <button key={name} className={i === life ? 'on' : ''} aria-pressed={i === life} onClick={() => setLife(i)}><i>{i + 1}</i>{name}</button>)}</div>
      <div className="card" aria-live="polite"><b>{life + 1}. {step[0]}</b> <span className={`tag ${statusOf(step[2])}`}>{statusOf(step[2])}</span><p>{step[1]}</p>
        {step[2].map((n) => <div className="pair" key={n}><span>{MODULES[n - 1].name}</span><span className={`tag ${MODULES[n - 1].status}`}>{MODULES[n - 1].status}</span></div>)}
        {step[2].length > 0 && <button className="link" onClick={() => go('group/' + step[3])}>See this work group <ArrowRight size={16} /></button>}</div>
    </div></section>

    <section className="band dark" id="s-agents"><div className="wrap">
      <span className="eyebrow" style={{ textAlign: 'center' }}>Agentic AI</span>
      <h2>Your Intelligent Team of Virtual Construction Specialists</h2>
      <p className="lead">One Managing Agent plans the job and calls the specialists. {AGENTS.length} agents in all. Most are rule-based checks over your own records; an AI model is optional, for reading plain-language instructions and documents.</p>
      <div className="org"><span className="boss">Managing Agent</span><div className="stem" />
        <div className="teams">{(['Engineering', 'Operations', 'Finance', 'Audit'] as const).map((x) => <button key={x} className={team === x ? 'on' : ''} aria-pressed={team === x} onClick={() => setTeam(x)}>{x}<small>{AGENTS.filter((a) => a.team === x).length} specialists</small></button>)}</div>
        <div className="roster">{AGENTS.filter((a) => a.team === team).map((a) => <span key={a.id}>{a.name}{a.status !== 'Working' ? ` (${a.status})` : ''}</span>)}</div>
      </div>
      <div className="points">{([[Mic, 'Typed or spoken instructions', 'Speech uses your browser, where it supports it.'], [UsersRound, 'Multi-agent collaboration', 'Each specialist reads its own records and reports.'], [FileSearch, 'Evidence-based', 'Findings carry their sources and how sure they are.'], [UserCheck, 'Human approval', 'Nothing is ordered, booked or sent without a named person.'], [ShieldCheck, 'Independent audit', 'A separate auditor agent rechecks.'], [History, 'Persistent state', 'A job can pause, resume and be checked again.']] as const).map(([I, a, b]) => <div key={a}><I size={20} aria-hidden="true" /> <b>{a}</b><small>{b}</small></div>)}</div>
      <div className="demoflow"><span className="tag Preview">Fictional example, not live data</span>
        <h4 style={{ margin: '10px 0 0' }}>“Arrange cement and steel for the next slab”</h4>
        <ol><li><b>Managing Agent</b> picks the stock, procurement and audit specialists.</li><li><b>Delivery and stock</b> finds cement running out. <span className="src">Source: stores register</span></li><li><b>Procurement planner</b> proposes an indent for the shortfall.</li><li><b>A manager</b> approves or rejects. Only then is the indent raised.</li><li><b>Independent auditor</b> rechecks, and every step is logged.</li></ol>
        <button onClick={openSample}>Run through the sample project</button></div>
    </div></section>

    <section className="band" id="s-product"><div className="wrap">
      <h2>Enterprise management</h2><p className="lead">One set of project records, from estimate to balance sheet.</p>
      <div className="grid">{CAPS.map(([name, ids, text]) => <div className="card" key={name}><b>{name}</b> <span className={`tag ${statusOf(ids)}`}>{statusOf(ids)}</span><p className="hint" style={{ margin: '8px 0 0' }}>{text}</p></div>)}</div>
      <h3 style={{ textAlign: 'center', marginTop: 28 }}>{t('Four integrated divisions')}</h3>
      <div className="grid">{DIVISIONS.map((d, i) => <button key={d.id} className="tile" onClick={() => go('group/' + d.groups[0])}><span className="ico"><b>{i + 1}</b></span><span><b>{t(d.name)}</b><small>{t(d.about)}</small></span></button>)}</div>
      <p style={{ textAlign: 'center' }}><button className="alt" onClick={() => go('modules')}>All {MODULES.length} modules in {GROUPS.length - 1} work groups</button></p>
    </div></section>

    <section className="band" id="s-exchange"><div className="wrap">
      <h2>{t('Digital Construction Labour Exchange — From Local Labour Addas to Nationwide Employment Opportunities.')}</h2>
      <p className="lead">{t('Individuals, mastris, contractors, companies and homeowners use the same exchange.')}</p>
      <div className="grid">{[['Labour Addas', 'Local gathering places listed with their location. Each is marked verified, user-reported or fictional demonstration.'], ['Daily availability', 'A worker says today, tomorrow or from a date. The statement expires on its own.'], ['Consent first', 'A mastri proposes and each worker confirms, unless the worker has given limited authority.'], ['Work away from home', 'Offers state wage, payment frequency, accommodation, food, travel and a grievance contact.']].map(([a, b]) => <div className="card" key={a}><b>{t(a)}</b><p className="hint" style={{ margin: '8px 0 0' }}>{t(b)}</p></div>)}</div>
      <p className="hint" style={{ textAlign: 'center' }}>{t('SMS and phone verification are simulated. Employers are not identity-verified.')}</p>
    </div></section>

    <section className="band white" id="s-employ"><div className="wrap">
      <h2>An employment ecosystem for the construction workforce</h2><p className="lead">Skilled and unskilled workers, mastris, contractors and homeowners meet in one labour exchange.</p>
      <div className="grid">{[['Post and find work', 'Workers search and save jobs. Employers search, shortlist and send work offers with terms.'], ['Assisted registration', 'A mastri or supervisor can register a worker who has no smartphone, with the worker’s consent.'], ['Your language', 'Twelve languages. These translations are drafts awaiting review by native speakers, and some text stays in English.'], ['Transparent earnings', 'The rate is shown before accepting. Payment is recorded by the hirer and confirmed by the worker.'], ['Fair work', 'Adults only. An agent flags offers below the minimum wage you set. Either side can complain.'], ['Honest limits', 'SMS is simulated and money is not moved by the app in this version.']].map(([a, b]) => <div className="card" key={a}><b>{a}</b><p className="hint" style={{ margin: '8px 0 0' }}>{b}</p></div>)}</div>
      <div className="row" style={{ justifyContent: 'center' }}><button onClick={() => go('signin/worker')}>{t('I want work')}</button><button className="alt" onClick={() => go('signin/hirer')}>{t('I need workers')}</button></div>
    </div></section>

    <section className="band" id="s-demo"><div className="wrap">
      <h2>See it working</h2><p className="lead">All sample names and figures are invented.</p>
      <div className="grid">
        <button className="tile" onClick={openSample}><span className="ico"><FolderOpen size={22} /></span><span><b>Explore a sample project</b><small>The real screens, read only</small></span></button>
        <a className="button alt" href={READY_PDF} download><Download size={20} /> Download the product walkthrough (PDF)</a>
        <button className="tile" onClick={() => go('tour')}><span className="ico"><PlayCircle size={22} /></span><span><b>Watch product walkthrough</b><small>Optional slideshow for video recording</small></span></button>
        <button className="tile" onClick={() => go('help')}><span className="ico"><BookOpen size={22} /></span><span><b>Help and tutorials</b><small>Step by step</small></span></button>
      </div>
    </div></section>

    <footer className="sitefoot" id="s-about"><div className="wrap cols">
      <div><Logo inverse size={34} /><p>From Tender to Handover. From Site to Balance Sheet.</p><p>A RaMYOS Initiative.</p></div>
      <div><h4>Product</h4><button className="link" onClick={() => jump('product')}>Enterprise management</button><button className="link" onClick={() => jump('agents')}>AI agents</button><button className="link" onClick={() => go('whatsnew')}>Version {VERSION}</button></div>
      <div><h4>Support</h4><button className="link" onClick={() => go('help')}>Help and tutorials</button><button className="link" onClick={() => go('info/limits')}>Capabilities and limitations</button><button className="link" onClick={() => go('info/contact')}>Contact</button><button className="link" onClick={() => go('info/about')}>About</button></div>
      <div><h4>Legal</h4><button className="link" onClick={() => go('info/privacy')}>Privacy policy</button><button className="link" onClick={() => go('info/terms')}>Terms of service</button><button className="link" onClick={() => go('info/accessibility')}>Accessibility</button></div>
    </div></footer>
  </main>;
}
