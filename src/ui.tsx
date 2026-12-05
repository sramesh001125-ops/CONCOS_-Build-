import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Lang } from './i18n.ts';

export const App = createContext<{ lang: Lang; t: (s: string) => string; user: any; say: (m: string) => void }>(null!);
export const useApp = () => useContext(App);

// Inside the walkthrough frame the app reads sample data and never touches this device's saved sign-in or queue.
const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const SAMPLE = query.get('tour');
export const SAMPLE_LANG = query.get('lang');
const device = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* storage blocked */ } } };
const store: typeof device = SAMPLE ? { get: () => null, set: () => {} } : device;
export { store };
let token = store.get('token') ?? '';
export const setToken = (v: string) => { token = v; store.set('token', v || null); };
export const hasToken = () => !!token;

export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const w = window as any; w.__pending = (w.__pending ?? 0) + 1;
  try {
  const res = await fetch((SAMPLE ? '/sample/api' : '/api') + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json();
  if (!res.ok) { const e: any = new Error(data.error ?? 'Request failed'); e.status = res.status; throw e; }
  return data;
  } finally { w.__pending -= 1; }
}

export function useData<T = any>(path: string | null): [T | undefined, () => void] {
  const [data, setData] = useState<T>(); const [n, setN] = useState(0); const { say } = useApp();
  useEffect(() => { let live = true; setData(undefined); if (path) api<T>(path).then((d) => live && setData(d)).catch((e) => live && say(e.message)); return () => { live = false; }; }, [path, n]);
  return [data, useCallback(() => setN((x) => x + 1), [])];
}

export function useAct() {
  const { say } = useApp();
  return async (fn: () => Promise<unknown>, done = 'Saved') => { try { await fn(); say(done); return true; } catch (e: any) { say(e.message); return false; } };
}

export type Field = { k: string; label: string; type?: 'text' | 'number' | 'date' | 'password' | 'check' | 'area'; options?: (string | [string, string])[]; value?: any; optional?: boolean };
export function Form({ fields, button = 'Save', onSubmit }: { fields: Field[]; button?: string; onSubmit: (v: Record<string, any>) => Promise<unknown> }) {
  const { t } = useApp();
  const init = () => Object.fromEntries(fields.map((f) => [f.k, f.value ?? (f.type === 'check' ? false : f.options ? (Array.isArray(f.options[0]) ? f.options[0][0] : f.options[0]) ?? '' : '')]));
  const [v, setV] = useState<Record<string, any>>(init); const [busy, setBusy] = useState(false);
  return (
    <form className="row card" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const done = await onSubmit({ ...init(), ...Object.fromEntries(Object.entries(v).filter(([, x]) => x !== '')) }); setBusy(false); if (done) setV(init()); }}>
      {fields.map((f) => {
        const set = (x: any) => setV((s) => ({ ...s, [f.k]: x }));
        const val = v[f.k] || (f.options ? (Array.isArray(f.options[0]) ? f.options[0]?.[0] : f.options[0]) ?? '' : '');
        if (f.type === 'check') return <div key={f.k} className="row" style={{ flexBasis: '100%' }}><input type="checkbox" id={f.k} checked={!!v[f.k]} onChange={(e) => set(e.target.checked)} /><label htmlFor={f.k}>{t(f.label)}</label></div>;
        return (
          <label key={f.k}>{t(f.label)}
            {f.options ? <select value={val} onChange={(e) => set(e.target.value)}>{f.options.map((o) => { const [a, b] = Array.isArray(o) ? o : [o, o]; return <option key={a} value={a}>{t(b)}</option>; })}</select>
              : f.type === 'area' ? <textarea rows={4} required={!f.optional} value={v[f.k]} onChange={(e) => set(e.target.value)} />
              : <input type={f.type ?? 'text'} step="any" required={!f.optional} value={v[f.k]} onChange={(e) => set(e.target.value)} />}
          </label>
        );
      })}
      <button disabled={busy}>{t(button)}</button>
    </form>
  );
}

export function Add({ title, children }: { title: string; children: React.ReactNode }) {
  const { t } = useApp();
  return <details className="add"><summary><span aria-hidden="true">+</span> {t(title)}</summary>{children}</details>;
}

const textOf = (n: React.ReactNode): string => (typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(textOf).join(' ') : '');

export function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  const { t } = useApp(); const [q, setQ] = useState('');
  if (!rows.length) return <div className="empty">Nothing here yet.</div>;
  const shown = q.trim() ? rows.filter((r) => textOf(r).toLowerCase().includes(q.trim().toLowerCase())) : rows;
  return <>{rows.length > 6 && <div className="filter"><input type="search" aria-label="Search this list" placeholder="Search this list" value={q} onChange={(e) => setQ(e.target.value)} /></div>}
    <div className="card scroll"><table className="stack"><thead><tr>{head.map((h, i) => <th key={i}>{t(h)}</th>)}</tr></thead><tbody>{shown.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} data-label={t(head[j])}>{c}</td>)}</tr>)}</tbody></table>{!shown.length && <p className="hint">No match.</p>}</div></>;
}

/** A confirmation a keyboard and screen reader can use. */
export function Confirm({ title, children, yes, onYes, onClose }: { title: string; children?: React.ReactNode; yes: string; onYes: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal?.(); }, []);
  return <dialog ref={ref} onClose={onClose} aria-label={title}><h3 style={{ marginTop: 0 }}>{title}</h3>{children}<div className="row"><button onClick={() => { onYes(); onClose(); }}>{yes}</button><button className="alt" onClick={onClose}>Cancel</button></div></dialog>;
}

export const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

export function listen(lang: Lang, onText: (s: string) => void, say: (m: string) => void) {
  const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
  if (!SR) return say('Voice input is not supported in this browser.');
  const rec = new SR(); rec.lang = { en: 'en-IN', hi: 'hi-IN', te: 'te-IN' }[lang];
  rec.onresult = (e: any) => onText(e.results[0][0].transcript);
  rec.onerror = () => say('Could not hear. Check microphone permission.');
  rec.start(); say('Listening...');
}
