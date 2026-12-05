// The walkthrough: the app shows its own screens (sample data, in a frame) and photographs them into a PDF.
// Every photograph is checked, so a screen that did not load is reported, never printed as a blank page.
// A slideshow of the same screens is offered for anyone who wants to record a video.
import { DISCLOSURES } from '../shared/capabilities.ts';
import { useEffect, useRef, useState } from 'react';
import { FileText, Download, Share2, Play, Pause, SkipBack, SkipForward, X } from 'lucide-react';
import { useApp } from './ui.tsx';
import { langOf, translate } from './i18n.ts';
import { VIEWS } from './nav.tsx';
import { READY_PDF } from './landing.tsx';
import { CHANGELOG, VERSION, changed } from '../shared/changelog.ts';
import { MODULES, AGENTS } from '../shared/catalog.ts';

type Who = 'public' | 'owner' | 'house' | 'hirer' | 'worker' | 'mastri' | 'supplier' | 'client' | 'consultant';
export interface Step { who: Who; route: string; title: string; text: string; part: string; wide?: boolean; tap?: string; sel?: string }
const PHONE = { w: 390, h: 760 }, DESK = { w: 1280, h: 800 };
const size = (s: Step) => (s.wide ? DESK : PHONE);

// Operational screens come from the app's own menu, so a new screen joins the tour by itself.
export function tourSteps(): Step[] {
  const s = (part: string, who: Who, route: string, title: string, text: string, extra: Partial<Step> = {}): Step => ({ part, who, route, title, text, ...extra });
  const land = (id: string, title: string, text: string) => s('Landing page (computer)', 'public', '', title, text, { wide: true, sel: '#s-' + id });
  const money = ['wages', 'accounts', 'finance', 'changes', 'cashplan', 'reports'], admin = ['backup', 'team', 'audit'], skip = ['command', 'approvals', 'agentmap', 'docs', 'labourai'];
  const screens = (part: string, ids: (id: string) => boolean) => VIEWS.filter((v) => ids(v.id)).map((v) => {
    const who: Who = v.id === 'bookings' ? 'hirer' : v.roles.includes('owner') ? 'owner' : v.roles.includes('worker') ? 'worker' : v.roles.includes('mastri') && v.roles.length === 1 ? 'mastri' : v.roles.includes('supplier') ? 'supplier' : v.roles.includes('client') ? 'client' : 'hirer';
    return s(part, who, v.id, v.label, v.help);
  });
  return [
    land('hero', 'What BuildCOSE is', 'Construction operating system and employment platform.'),
    land('solutions', 'One platform, every stakeholder', 'Six entry points. What is not built yet is labelled.'),
    land('how', 'Construction lifecycle', 'From tender to maintenance, with what works today.'),
    land('agents', 'AI agents', 'The managing agent and specialists, with a fictional example.'),
    land('product', 'Enterprise management', 'Capabilities, marked Working or Preview.'),
    land('employ', 'Employment ecosystem', 'Workers, mastris, contractors and homeowners.'),
    land('demo', 'Demonstration', 'Sample project, walkthrough and help.'),
    s('Landing page (phone)', 'public', '', 'Landing page on a phone', 'The same page on a small screen.'),
    s('Entry points', 'public', 'signin/choose', 'Choose your role', 'Each stakeholder starts here.'),
    s('Entry points', 'public', 'signin/company', 'Company registration', 'Name, mobile and PIN.'),
    s('Entry points', 'public', 'signin/worker', 'Worker registration', 'Skill, area, rate, age and consent.'),
    s('Entry points', 'public', 'signin/login', 'Sign in', 'Mobile and PIN.'),
    s('Entry points', 'public', 'info/suppliers', 'About the supplier desk', 'What suppliers can and cannot do.'),
    s('Dashboards', 'owner', '', 'Company dashboard (computer)', 'Management command centre with figures from records.', { wide: true }),
    s('Dashboards', 'owner', '', 'Company dashboard (phone)', 'The same on a phone.'),
    s('Dashboards', 'house', '', 'Home builder dashboard', 'Budget, spending, progress, materials and workers.'),
    s('Dashboards', 'worker', '', 'Worker dashboard', 'Large buttons, voice, bookings and money.'),
    s('Dashboards', 'hirer', '', 'Hirer dashboard', 'Post work, find workers, follow bookings.'),
    s('Dashboards', 'mastri', '', 'Mastri dashboard', 'Team, contracts, recruitment and earnings.'),
    s('Dashboards', 'supplier', '', 'Supplier desk', 'Catalogue, enquiries, quotations and delivery notes.'),
    s('Dashboards', 'client', '', 'Client view', 'The shared project without costs.'),
    s('Dashboards', 'consultant', '', 'Consultant view', 'Drawings, queries and remarks.'),
    s('Navigation', 'owner', '', 'Menu on a phone', 'Every screen, by work group.', { tap: '.bottomnav button:last-child' }),
    s('Agents', 'owner', 'command', 'Agent command centre', 'The job, its result and the actions waiting for approval.', { wide: true }),
    s('Agents', 'owner', 'command', 'Command centre on a phone', 'Managing agent result.'),
    s('Agents', 'owner', 'command/steps', 'Execution plan and audit', 'Each agent, its findings, sources and how sure it is.'),
    s('Agents', 'owner', 'approvals', 'Approval centre', 'Everything waiting for a person.'),
    s('Agents', 'owner', 'agentmap', 'Agent map', 'Every agent and how a job flows.'),
    s('Agents', 'owner', 'docs', 'Bid documents', 'Specialists read bid files and cite them.'),
    s('Agents', 'hirer', 'labourai', 'Labour assistant', 'Say what workers you need.'),
    ...screens('Operations', (id) => !money.includes(id) && !admin.includes(id) && !skip.includes(id)),
    ...screens('Money and reports', (id) => money.includes(id)),
    s('Money and reports', 'owner', 'accounts', 'Trial balance, profit and loss, balance sheet', 'Built from the same records.', { tap: '[role=tab]:nth-child(5)' }),
    s('Money and reports', 'owner', 'accounts', 'Budget against actual', 'Spending by category, whole company.', { tap: '[role=tab]:nth-child(3)' }),
    s('Money and reports', 'owner', 'reports', 'Reports on a computer', 'Site, budget, cash flow and client view.', { wide: true }),
    s('Operations', 'owner', 'schedule', 'Schedule timeline', 'Activities against today.', { wide: true }),
    s('Operations', 'owner', 'stores', 'Stores on a computer', 'Stock, indent, receipt and issue.', { wide: true }),
    ...screens('Security and administration', (id) => admin.includes(id)),
    s('Security and administration', 'public', 'info/privacy', 'Privacy policy (draft)', 'What is stored and who sees it.'),
    s('Help', 'public', 'help', 'Help', 'Guides and walkthrough.'),
    s('Help', 'public', 'whatsnew', "What's new", 'Changes in every version.'),
  ];
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const place = (frame: HTMLIFrameElement, s: Step) => { frame.width = String(size(s).w); frame.height = String(size(s).h); };

/** Puts the frame on a step. True only when that screen has really finished loading. */
async function show(frame: HTMLIFrameElement, step: Step, lang: string) {
  const { w } = size(step);
  const key = `${step.who}:${w}`;
  const src = `${location.pathname}?tour=${step.who}&lang=${lang}`;
  const fresh = frame.dataset.key !== key || !!step.tap || !frame.contentDocument?.querySelector('main');
  place(frame, step);
  if (fresh) {
    await new Promise<void>((done) => { const give = setTimeout(done, 30_000); frame.onload = () => { clearTimeout(give); done(); }; frame.src = `${src}&n=${Date.now()}#/${step.route}`; });
    frame.dataset.key = key;
  } else frame.contentWindow!.location.hash = '/' + step.route;
  const settle = async () => {
    let quiet = 0;
    for (let i = 0; i < 150 && quiet < 3; i++) {
      await pause(120);
      const doc = frame.contentDocument, main = doc?.querySelector('main');
      if (doc?.querySelector('[data-sample-error]')) return false;
      const loading = !main || (frame.contentWindow as any).__pending || !!doc!.querySelector('[data-loading]');
      quiet = loading ? 0 : quiet + 1;
    }
    return quiet >= 3;
  };
  let ok = await settle();
  if (ok && step.tap) { frame.contentDocument?.querySelector<HTMLElement>(step.tap)?.click(); await pause(350); ok = await settle(); }
  return ok;
}

const MAX_HEIGHT = 12000;
/** Cuts a long screenshot into page-sized pieces with a small overlap. Pieces with nothing on them are dropped. */
async function slices(url: string, height: number, each: number) {
  const img = new Image(); img.src = url; await img.decode();
  const k = img.height / height, out: { data: string; h: number }[] = [];
  for (let top = 0; top < height - 30; top += each - 30) {
    const part = Math.min(each, height - top), c = document.createElement('canvas');
    c.width = img.width; c.height = Math.round(part * k);
    c.getContext('2d')!.drawImage(img, 0, top * k, img.width, part * k, 0, 0, c.width, c.height);
    const data = c.toDataURL('image/jpeg', 0.72);
    if (!out.length || !(await looksBlank(data))) out.push({ data, h: part });
    if (top + part >= height) break;
  }
  return out;
}

/** A picture that is nearly one flat colour is a failed capture. */
async function looksBlank(url: string) {
  const img = new Image(); img.src = url; await img.decode();
  const c = document.createElement('canvas'); c.width = 60; c.height = 90;
  const g = c.getContext('2d')!; g.drawImage(img, 0, 0, 60, 90);
  const d = g.getImageData(0, 0, 60, 90).data, seen = new Map<string, number>();
  for (let i = 0; i < d.length; i += 4) { const k = `${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`; seen.set(k, (seen.get(k) ?? 0) + 1); }
  return Math.max(...seen.values()) / (d.length / 4) > 0.995;
}

// The PDF's built-in font has Latin letters only. Other scripts are drawn by the browser, which shapes
// them correctly, and placed as pictures. Urdu is drawn right to left.
const NOT_LATIN = /[^\x00-\u024F\u2010-\u2027\u20B9]/;
async function pictureLines(text: string, pt: number, bold: boolean, colour: string, widthPt: number, rtl: boolean) {
  const k = 3, font = `${bold ? 700 : 400} ${pt * k}px ${getComputedStyle(document.body).fontFamily}`;
  await document.fonts.load(font, text).catch(() => {});
  const probe = document.createElement('canvas').getContext('2d')!; probe.font = font;
  const rows: string[] = [];
  for (const word of text.split(/\s+/)) {
    const last = rows[rows.length - 1], next = last ? `${last} ${word}` : word;
    if (last && probe.measureText(next).width <= widthPt * k) rows[rows.length - 1] = next; else rows.push(word);
  }
  return rows.map((row) => {
    const c = document.createElement('canvas'); c.width = widthPt * k; c.height = Math.ceil(pt * 1.75 * k);
    const g = c.getContext('2d')!; g.font = font; g.fillStyle = colour; g.textBaseline = 'middle';
    g.direction = rtl ? 'rtl' : 'ltr'; g.textAlign = rtl ? 'right' : 'left';
    g.fillText(row, rtl ? c.width : 0, c.height / 2);
    return { data: c.toDataURL('image/png'), h: c.height / k };
  });
}

export function Tour() {
  const { lang, say } = useApp();
  const [steps] = useState(tourSteps);
  const [mode, setMode] = useState<'idle' | 'play' | 'pdf'>('idle');
  const [i, setI] = useState(0); const [paused, setPaused] = useState(false); const [ready, setReady] = useState(false);
  const [onlyNew, setOnlyNew] = useState(false); const [aloud, setAloud] = useState(false);
  const [pdf, setPdf] = useState<{ url: string; name: string; file: File; shots: number; missed: string[] } | null>(null);
  const done = useRef<HTMLDivElement>(null);
  // A page shown inside another page (such as an editor preview) may not be allowed to save files.
  const embedded = window.self !== window.top;
  const frame = useRef<HTMLIFrameElement>(null); const stop = useRef(false);
  const list = onlyNew ? steps.filter((s) => changed(s.route.split('/')[0])) : steps;
  const step = list[i];

  useEffect(() => () => { stop.current = true; window.speechSynthesis?.cancel(); }, []);

  useEffect(() => {
    if (mode !== 'play' || !step || !frame.current) return;
    let live = true; setReady(false);
    show(frame.current, step, lang).then(() => live && setReady(true));
    return () => { live = false; };
  }, [mode, i]);

  useEffect(() => {
    if (mode !== 'play' || !ready || paused || !step) return;
    let timer = 0, live = true;
    if (step.sel) frame.current?.contentDocument?.querySelector(step.sel)?.scrollIntoView();
    const next = () => { if (live) { if (i + 1 < list.length) { setReady(false); setI(i + 1); } else setPaused(true); } };
    if (aloud && window.speechSynthesis) {
      const u = new SpeechSynthesisUtterance(`${step.title}. ${step.text}`); u.lang = 'en-IN';
      u.onend = () => { timer = window.setTimeout(next, 1200); };
      window.speechSynthesis.cancel(); window.speechSynthesis.speak(u);
    } else timer = window.setTimeout(next, 4000);
    return () => { live = false; clearTimeout(timer); window.speechSynthesis?.cancel(); };
  }, [mode, ready, paused, i, aloud]);

  const close = () => { if (mode === 'pdf') say('PDF cancelled. Tap Make a fresh PDF to start again.'); stop.current = true; setMode('idle'); setPaused(false); };
  useEffect(() => { if (pdf) done.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, [pdf]);
  const canShare = !!pdf && !!navigator.canShare?.({ files: [pdf.file] });
  const share = () => navigator.share({ files: [pdf!.file], title: pdf!.name }).catch((e) => { if (e.name !== 'AbortError') say('Sharing is not allowed here. Open the app in its own tab.'); });
  const play = () => { if (!list.length) return say('No changed screens in this version.'); setI(0); setPaused(false); setReady(false); setMode('play'); };

  const makePdf = async () => {
    if (!list.length) return say('No changed screens in this version.');
    stop.current = false; setPdf(null); setI(0); setPaused(false); setMode('pdf');
    try {
      // Build the sample company once, up front. If that fails there is nothing to photograph.
      const sample = await fetch('/sample/tour', { signal: AbortSignal.timeout(90_000) });
      if (!sample.ok) throw new Error(`the sample company could not be prepared (server answered ${sample.status}: ${(await sample.json().catch(() => ({}))).error ?? 'no details'})`);
      const [{ jsPDF }, { domToJpeg }] = await Promise.all([import('jspdf'), import('modern-screenshot')]);
      await pause(100);
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      let y = 70, colour = '#172a46';
      const ink = (c: string) => { colour = c; doc.setTextColor(c); };
      const line = async (english: string, pt = 11, bold = false) => {
        // "- item" and "Screen   [Changed in vX]" are translated part by part.
        const text = english.split(/(?<=^- )|\s{3}/).map((x) => translate(x)).join(' ');
        if (NOT_LATIN.test(text)) {
          for (const row of await pictureLines(text, pt, bold, colour, 515, 'rtl' in langOf(lang))) {
            if (y > 800) { doc.addPage(); y = 60; }
            doc.addImage(row.data, 'PNG', 40, y - pt, 515, row.h, undefined, 'FAST'); y += row.h;
          }
          return;
        }
        doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(pt);
        for (const part of doc.splitTextToSize(text, 515)) { if (y > 800) { doc.addPage(); y = 60; } doc.text(part, 40, y); y += pt * 1.45; }
      };
      doc.setFillColor(25, 46, 76); doc.rect(0, 0, 595, 190, 'F'); ink('#ffffff');
      await line('BuildCOSE', 28, true); y += 4; await line('Comprehensive Integrated Construction Operating System & Employment Platform', 12);
      await line('From Tender to Handover. From Site to Balance Sheet.', 11); await line(`Product walkthrough, version ${VERSION}. A RaMYOS Initiative.`, 11);
      ink('#172a46'); y = 220;
      await line(`Made by the app on ${new Date().toLocaleDateString('en-IN')}. All names and figures are invented samples.`);
      y += 8; await line("New in this version", 13, true); for (const c of CHANGELOG[0].changes) await line(`- ${c.text}`);
      y += 8; await line('Still in preview or not built', 13, true);
      await line(`Preview modules: ${MODULES.filter((m) => m.status !== 'Working').map((m) => m.name).join(', ')}. Preview agents: ${AGENTS.filter((a) => a.status !== 'Working').map((a) => a.name).join(', ')}.`);
      await line('Please know', 11, true); for (const d of DISCLOSURES) await line(`- ${d}`);
      await line('The full list is the last section, Capabilities and limitations.');

      const missed: string[] = []; let shots = 0, part = '';
      for (let n = 0; n < list.length; n++) {
        if (stop.current) return;
        setI(n);
        const s = list[n], { w, h } = size(s);
        let img = '', iw = w, ih = h;
        for (let attempt = 0; attempt < 2 && !img; attempt++) {
          const el = frame.current;
          if (!el) throw new Error('the walkthrough window was closed');
          if (attempt) el.dataset.key = '';
          const loaded = await show(el, s, lang);
          if (stop.current || !el.isConnected) return;
          if (!loaded) continue;
          const page = el.contentDocument!;
          // The capture copies attributes, not the live choice, so mark chosen dropdown options.
          page.querySelectorAll('select').forEach((x) => Array.from(x.options).forEach((o) => o.toggleAttribute('selected', o.selected)));
          const node = s.sel ? page.querySelector<HTMLElement>(s.sel) : page.documentElement;
          if (!node || (node.textContent ?? '').trim().length < 20) continue;
          if (s.sel) { iw = node.offsetWidth; ih = node.offsetHeight; }
          else if (!s.tap?.includes('bottomnav')) {
            // Make the frame as tall as the screen's content, so nothing below the first view is left out.
            ih = Math.min(MAX_HEIGHT, Math.max(h, page.documentElement.scrollHeight));
            if (ih > h) { el.height = String(ih); await pause(250); }
          }
          const shot = await domToJpeg(node, { width: iw, height: ih, scale: s.wide || ih > 5000 ? 1 : 1.25, quality: 0.72, backgroundColor: [node, page.body].map((x) => getComputedStyle(x).backgroundColor).find((c) => c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') ?? '#ffffff', timeout: 15_000 });
          if (!(await looksBlank(shot))) img = shot;
        }
        if (stop.current) return;
        if (!img) { missed.push(s.title); continue; }
        shots++;
        doc.addPage('a4', s.wide ? 'landscape' : 'portrait'); y = 36;
        const pageW = doc.internal.pageSize.getWidth(), pageH = doc.internal.pageSize.getHeight();
        if (s.part !== part) { part = s.part; ink('#385f91'); await line(lang === 'en' ? part.toUpperCase() : part, 9, true); ink('#172a46'); }
        await line(`${s.title}${changed(s.route.split('/')[0]) ? `   [Changed in v${VERSION}]` : ''}`, 14, true); await line(s.text);
        const room = pageH - 36 - y;
        const frameImage = (data: string, x: number, wide: number, tall: number) => { doc.addImage(data, 'JPEG', x, y, wide, tall); doc.setDrawColor(200, 210, 225); doc.rect(x, y, wide, tall); };
        if (ih <= h * 1.15) {
          const scale = Math.min((pageW - 80) / iw, room / ih);
          frameImage(img, (pageW - iw * scale) / 2, iw * scale, ih * scale);
        } else {
          // A long screen runs on in columns: two side by side for a phone, one for a computer or a landing page section.
          const cols = s.wide || s.sel ? 1 : 2, colW = (pageW - 80 - 16 * (cols - 1)) / cols, scale = colW / iw;
          const parts = await slices(img, ih, Math.floor(room / scale));
          for (let k = 0; k < parts.length; k++) {
            if (k && k % cols === 0) { doc.addPage('a4', s.wide ? 'landscape' : 'portrait'); y = 36; await line(`${s.title} (continued)`, 11, true); }
            frameImage(parts[k].data, 40 + (k % cols) * (colW + 16), colW, parts[k].h * scale);
          }
        }
        if (ih >= MAX_HEIGHT) await line('This list goes on; only the first part is shown.', 9);
      }
      if (!shots) throw new Error('no screen could be captured on this device. Use the ready copy.');
      doc.addPage('a4', 'portrait'); y = 60; await line('Capture check', 14, true); await line(`${shots} of ${list.length} screens captured and checked.`);
      if (missed.length) { await line('Not captured (left out rather than printed blank):', 11, true); for (const m of missed) await line(`- ${m}`); }
      const name = `BuildCOSE_Walkthrough_v${VERSION}.pdf`;
      const file = new File([doc.output('blob')], name, { type: 'application/pdf' });
      setPdf({ url: URL.createObjectURL(file), name, file, shots, missed });
      say(missed.length ? `PDF made. ${missed.length} screen(s) could not be captured.` : 'PDF is ready. Tap Download.');
    } catch (e: any) { if (!stop.current) say(`Could not make the PDF: ${e.message}`); }
    finally { setMode('idle'); }
  };

  const view = step ? size(step) : PHONE;
  const scale = Math.min(1, (window.innerWidth - 16) / view.w, (window.innerHeight - 190) / view.h);
  return <>
    <div className="card"><b>Walkthrough PDF with screenshots</b>
      <p>The ready copy downloads at once. It was made by this app's own PDF maker for version {VERSION}.</p>
      <a className="button gold" href={READY_PDF} download><Download size={18} />Download ready PDF</a>
    </div>
    <div className="card"><b>Make a fresh one on this device</b>
      <p>{list.length} screens, phone and computer views, invented sample data only. It can take a few minutes on a phone.</p>
      <label className="check"><input type="checkbox" checked={onlyNew} disabled={mode !== 'idle'} onChange={(e) => { setOnlyNew(e.target.checked); setI(0); }} /> Only screens changed in version {VERSION}</label>
      <button onClick={makePdf} disabled={mode !== 'idle'}><FileText size={18} />Make a fresh PDF</button>
      {mode === 'pdf' && step && <div className="msg" role="status" style={{ marginTop: 12 }}>Screen {i + 1} of {list.length}: {step.title}. Keep this page open.<progress max={list.length} value={i + 1} /><div className="row"><button className="alt small" onClick={close}><X size={16} />Cancel PDF</button></div></div>}
      {embedded && <p><small>You are viewing the app inside another page, which may block downloads. <a href={`${location.pathname}#/tour`} target="_blank" rel="noopener">Open the app in its own tab</a>.</small></p>}
      {pdf && <div ref={done} className="msg" style={{ marginTop: 12 }}><b>{pdf.name} is ready</b>
        <div><small>{pdf.shots} screens captured{pdf.missed.length ? `; not captured: ${pdf.missed.join(', ')}` : ', none blank'}.</small></div>
        <div className="row"><a className="button" href={pdf.url} download={pdf.name}><Download size={18} />Download</a>{canShare && <button className="alt" onClick={share}><Share2 size={18} />Share or save</button>}</div></div>}
    </div>
    <details className="add"><summary>Optional: slideshow for a video</summary>
      <p>Start your screen recorder, then play. Stop recording when it ends.</p>
      <label className="check"><input type="checkbox" checked={aloud} onChange={(e) => setAloud(e.target.checked)} /> Read the captions aloud</label>
      <button className="alt" onClick={play} disabled={mode !== 'idle'}><Play size={18} />Play slideshow</button>
    </details>
    {mode === 'pdf' && <iframe ref={frame} className="workframe" title="Screen being captured" tabIndex={-1} aria-hidden="true" width={PHONE.w} height={PHONE.h} />}
    {mode === 'play' && step && <div className="player" role="dialog" aria-label="Walkthrough slideshow">
      <div className="caption"><b>{i + 1}/{list.length} · {step.title}</b>{changed(step.route.split('/')[0]) && <span className="new">Changed in v{VERSION}</span>}<br />{step.text}</div>
      <div style={{ width: view.w * scale, height: view.h * scale }}><iframe ref={frame} title="Screen being shown" width={view.w} height={view.h} style={{ transform: `scale(${scale})` }} /></div>
      <div className="controls">
        <button className="alt" aria-label="Previous" disabled={i === 0} onClick={() => { setReady(false); setI(i - 1); }}><SkipBack size={18} /></button>
        <button className="alt" aria-label={paused ? 'Play' : 'Pause'} onClick={() => setPaused(!paused)}>{paused ? <Play size={18} /> : <Pause size={18} />}</button>
        <button className="alt" aria-label="Next" disabled={i + 1 >= list.length} onClick={() => { setReady(false); setI(i + 1); }}><SkipForward size={18} /></button>
        <button className="alt" onClick={close}><X size={18} />Close</button>
      </div>
    </div>}
  </>;
}

export function WhatsNew() {
  return <><h1>What's new</h1>{CHANGELOG.map((r) => <div className="card" key={r.version}><h3 style={{ marginTop: 0 }}>Version {r.version} · {r.date}</h3><ul>{r.changes.map((c) => <li key={c.text}>{c.text}</li>)}</ul></div>)}</>;
}
