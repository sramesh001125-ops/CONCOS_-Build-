import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { SAMPLE, setToken } from './ui.tsx';
import { langOf, setLanguage } from './i18n.ts';
import { store, SAMPLE_LANG } from './ui.tsx';
import './style.css';

const root = createRoot(document.getElementById('root')!);
// The saved language is ready before the first screen, so it does not flash in English.
const start = () => { void setLanguage(langOf(SAMPLE_LANG || store.get('lang')).code).finally(() => root.render(<App />)); };

if (SAMPLE && SAMPLE !== 'public') {
  // The sample company is built on first use. Say so while waiting, and say why if it cannot be built.
  root.render(<div className="empty" data-loading>Preparing the sample company…</div>);
  fetch('/sample/tour', { signal: AbortSignal.timeout(60_000) })
    .then(async (r) => { const j = await r.json(); if (!r.ok || !j[SAMPLE!]) throw new Error(j.error ?? `server answered ${r.status}`); setToken(j[SAMPLE!]); start(); })
    .catch((e) => root.render(<div className="empty" data-sample-error={e.message}>The sample company could not be prepared: {e.message}. <a href={location.pathname}>Go back</a></div>));
} else start();
