// The app walks through its own screens (sample data, inside a frame) for video recording or a PDF.
import { useEffect, useRef, useState } from 'react';
import { useApp } from './ui.tsx';
import { VIEWS } from './nav.tsx';
import { GROUPS } from '../shared/catalog.ts';
import { CHANGELOG, VERSION, changed } from '../shared/changelog.ts';

const W = 390, H = 760;
type Who = 'public' | 'owner' | 'hirer' | 'worker';
interface Step { who: Who; route: string; title: string; text: string; tap?: string }

// Built from the app's own menu, so a new screen joins the tour by itself.
export function tourSteps(): Step[] {
  const s = (who: Who, route: string, title: string, text: string, tap?: string): Step => ({ who, route, title, text, tap });
  const who = (roles: string[], group: string): Who => group !== 'labour' ? 'owner' : roles.includes('worker') ? 'worker' : roles.includes('hirer') ? 'hirer' : 'owner';
  const order: Who[] = ['owner', 'hirer', 'worker'];
  return [
    s('public', '', 'Start page', 'Choose what you want to do: find work, hire workers, or run a company.'),
    s('public', '', 'The menu', 'Tap the three lines to move anywhere.', '.burger'),
    s('public', 'signin/worker', 'Register', 'Fill your name, mobile number, PIN and skill, then tap Register.'),
    s('public', 'workflow', 'Work flow', 'The steps of a job. Tap a step to see its modules.'),
    s('public', 'modules', 'All modules', 'Modules and agents are kept in groups.'),
    ...GROUPS.map((g) => s('public', 'group/' + g.id, g.name, g.about + '.')),
    s('owner', '', 'Company home', 'Large buttons for each job.'),
    ...order.flatMap((w) => [
      ...(w === 'worker' ? [s('worker', '', 'Worker home', 'A worker sees only what a worker needs.')] : []),
      ...VIEWS.filter((v) => who(v.roles, v.group) === w).flatMap((v) => v.id !== 'command' ? [s(w, v.id, v.label, v.help)]
        : [s(w, v.id, v.label, 'A job given in plain words: the summary and the actions waiting for approval.'), s(w, 'command/steps', 'What each agent did', 'Every agent, its findings, sources and how sure it is.')]),
    ]),
    s('public', 'whatsnew', "What's new", 'Changes in every version.'),
    s('public', 'help', 'Help', 'Play this tour or make the PDF from here.'),
  ];
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Puts the frame on a step and waits until the screen has finished loading.
async function show(frame: HTMLIFrameElement, step: Step, lang: string) {
  const src = `${location.pathname}?tour=${step.who}&lang=${lang}`;
  const fresh = !frame.getAttribute('src')?.startsWith(src + '&') || !!step.tap || !frame.contentDocument?.querySelector('main');
  if (fresh) {
    await new Promise<void>((done) => { frame.onload = () => done(); frame.src = `${src}&n=${Date.now()}#/${step.route}`; });
  } else frame.contentWindow!.location.hash = '/' + step.route;
  const settle = async () => {
    let quiet = 0;
    for (let i = 0; i < 60 && quiet < 3; i++) {
      await pause(150);
      const w = frame.contentWindow as any;
      quiet = w?.document.querySelector('main') && !w.__pending ? quiet + 1 : 0;
    }
  };
  await settle();
  if (step.tap) { frame.contentDocument?.querySelector<HTMLElement>(step.tap)?.click(); await pause(300); await settle(); }
}

export function Tour() {
  const { lang, say } = useApp();
  const [steps] = useState(tourSteps);
  const [mode, setMode] = useState<'idle' | 'play' | 'pdf'>('idle');
  const [i, setI] = useState(0); const [paused, setPaused] = useState(false); const [ready, setReady] = useState(false);
  const [onlyNew, setOnlyNew] = useState(false); const [aloud, setAloud] = useState(false); const [pdf, setPdf] = useState<{ url: string; name: string; file: File } | null>(null);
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
    const next = () => { if (live) { if (i + 1 < list.length) { setReady(false); setI(i + 1); } else setPaused(true); } };
    if (aloud && window.speechSynthesis) {
      const u = new SpeechSynthesisUtterance(`${step.title}. ${step.text}`); u.lang = 'en-IN';
      u.onend = () => { timer = window.setTimeout(next, 1200); };
      window.speechSynthesis.cancel(); window.speechSynthesis.speak(u);
    } else timer = window.setTimeout(next, 4000);
    return () => { live = false; clearTimeout(timer); window.speechSynthesis?.cancel(); };
  }, [mode, ready, paused, i, aloud]);

  const close = () => { if (mode === 'pdf') say('PDF cancelled. Tap Make PDF to start again.'); stop.current = true; setMode('idle'); setPaused(false); };
  useEffect(() => { if (pdf) done.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, [pdf]);
  const canShare = !!pdf && !!navigator.canShare?.({ files: [pdf.file] });
  const share = () => navigator.share({ files: [pdf!.file], title: pdf!.name }).catch((e) => { if (e.name !== 'AbortError') say('Sharing is not allowed here. Open the app in its own tab.'); });
  const play = () => { if (!list.length) return say('No changed screens in this version.'); setI(0); setPaused(false); setReady(false); setMode('play'); };

  const makePdf = async () => {
    if (!list.length) return say('No changed screens in this version.');
    stop.current = false; setPdf(null); setI(0); setPaused(false); setMode('pdf');
    try {
      const [{ jsPDF }, { domToJpeg }] = await Promise.all([import('jspdf'), import('modern-screenshot')]);
      await pause(100);
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      let y = 70;
      const line = (text: string, size = 11, bold = false) => {
        doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size);
        for (const part of doc.splitTextToSize(text, 515)) { if (y > 800) { doc.addPage(); y = 60; } doc.text(part, 40, y); y += size * 1.5; }
      };
      line('RaMYOS BuildCOSE', 22, true); line(`Walkthrough, version ${VERSION}`, 14);
      line(`Made by the app on ${new Date().toLocaleDateString('en-IN')}. ${list.length} screens. All names and figures are invented samples.`);
      y += 16; line("What's new", 15, true);
      for (const r of CHANGELOG) { line(`Version ${r.version} (${r.date})`, 12, true); r.changes.forEach((c) => line(`- ${c.text}`)); y += 6; }
      for (let n = 0; n < list.length; n++) {
        if (stop.current) return;
        setI(n);
        const s = list[n];
        const el = frame.current;
        if (!el) throw new Error('the walkthrough window was closed');
        await show(el, s, lang);
        // Closed while the screen was loading: stop quietly.
        if (stop.current || !el.isConnected) return;
        // The capture copies attributes, not the live choice, so mark chosen dropdown options.
        el.contentDocument!.querySelectorAll('select').forEach((el) => Array.from(el.options).forEach((o) => o.toggleAttribute('selected', o.selected)));
        const img = await domToJpeg(el.contentDocument!.documentElement, { width: W, height: H, scale: 1.5, quality: 0.8, backgroundColor: '#f6f6fa' });
        if (stop.current) return;
        doc.addPage(); y = 40;
        line(`${n + 1}. ${s.title}${changed(s.route.split('/')[0]) ? `   [Changed in v${VERSION}]` : ''}`, 14, true); line(s.text);
        const h = Math.min(800 - y, 660), w = h * W / H;
        doc.addImage(img, 'JPEG', (595 - w) / 2, y, w, h); doc.rect((595 - w) / 2, y, w, h);
      }
      const name = `BuildCOSE_Walkthrough_v${VERSION}.pdf`;
      const file = new File([doc.output('blob')], name, { type: 'application/pdf' });
      setPdf({ url: URL.createObjectURL(file), name, file });
      say('PDF is ready. Tap Download.');
    } catch (e: any) { if (!stop.current) say(`Could not make the PDF: ${e.message}`); }
    finally { setMode('idle'); }
  };

  const scale = Math.min(1, (window.innerWidth - 16) / W, (window.innerHeight - 190) / H);
  return <>
    <div className="card">
      <p>The app shows every screen by itself, using invented sample data. Your own data is never shown.</p>
      <label className="check"><input type="checkbox" checked={onlyNew} onChange={(e) => { setOnlyNew(e.target.checked); setI(0); }} /> Only screens changed in version {VERSION}</label>
      <label className="check"><input type="checkbox" checked={aloud} onChange={(e) => setAloud(e.target.checked)} /> Read the captions aloud</label>
      <div className="row"><button onClick={play}>▶ Play tour</button><button className="alt" onClick={makePdf} disabled={mode !== 'idle'}>📄 Make PDF</button></div>
      {embedded && <p className="hint">You are viewing the app inside another page, which may block downloads. <a href={`${location.pathname}#/tour`} target="_blank" rel="noopener">Open the app in its own tab</a>, then make the PDF there.</p>}
      {pdf && <div ref={done} className="msg"><b>✅ {pdf.name} is ready</b>
        <div className="row"><a className="button" href={pdf.url} download={pdf.name}>⬇ Download</a>{canShare && <button className="alt" onClick={share}>📤 Share or save</button>}</div></div>}
    </div>
    <div className="card"><h3>To make a video</h3><p>Start your phone or computer screen recorder, then tap Play tour. Stop recording when it ends. Choose the language at the top before you start.</p></div>
    {mode !== 'idle' && step && <div className="player" role="dialog" aria-label="Walkthrough">
      <div className="caption"><b>{i + 1}/{list.length} · {step.title}</b>{changed(step.route.split('/')[0]) && <span className="new">Changed in v{VERSION}</span>}<br />{mode === 'pdf' ? <>Making the PDF: screen {i + 1} of {list.length}. Please wait, do not close.<br /><progress max={list.length} value={i + 1} /></> : step.text}</div>
      <div style={{ width: W * scale, height: H * scale }}><iframe ref={frame} title="Screen being shown" width={W} height={H} style={{ transform: `scale(${scale})` }} /></div>
      <div className="controls">
        {mode === 'play' && <><button className="alt" disabled={i === 0} onClick={() => { setReady(false); setI(i - 1); }}>⏮</button>
          <button className="alt" onClick={() => setPaused(!paused)}>{paused ? '▶' : '⏸'}</button>
          <button className="alt" disabled={i + 1 >= list.length} onClick={() => { setReady(false); setI(i + 1); }}>⏭</button></>}
        <button className="alt" onClick={close}>{mode === 'pdf' ? '✕ Cancel PDF' : '✕ Close'}</button>
      </div>
    </div>}
  </>;
}

export function WhatsNew() {
  return <><h2>What's new</h2>{CHANGELOG.map((r) => <div className="card" key={r.version}><h3>Version {r.version} · {r.date}</h3><ul>{r.changes.map((c) => <li key={c.text}>{c.text}</li>)}</ul></div>)}</>;
}
