// Localisation. Screens are written in English; this turns whatever is on screen into the chosen language.
// - Wording lives in src/locales/<code>.txt, one numbered line per entry of en.txt. Add a language there and in LANGS.
// - Anything with no entry stays in English. Names and records typed by people are not translated.
// - With a Gemini key the server fills further entries (server/translate.ts); {0}, {1} stand for numbers and names.
// All bundled wording is drafted by an AI model and has NOT been reviewed by a professional translator.
import { EXTRA } from './locales/extra.ts';

export const LANGS = [
  { code: 'en', name: 'English', speech: 'en-IN' }, { code: 'hi', name: 'हिन्दी', speech: 'hi-IN' }, { code: 'te', name: 'తెలుగు', speech: 'te-IN' },
  { code: 'ta', name: 'தமிழ்', speech: 'ta-IN' }, { code: 'ml', name: 'മലയാളം', speech: 'ml-IN' }, { code: 'kn', name: 'ಕನ್ನಡ', speech: 'kn-IN' },
  { code: 'mr', name: 'मराठी', speech: 'mr-IN' }, { code: 'bn', name: 'বাংলা', speech: 'bn-IN' }, { code: 'gu', name: 'ગુજરાતી', speech: 'gu-IN' },
  { code: 'pa', name: 'ਪੰਜਾਬੀ', speech: 'pa-IN' }, { code: 'or', name: 'ଓଡ଼ିଆ', speech: 'or-IN' }, { code: 'ur', name: 'اردو', speech: 'ur-IN', rtl: true },
] as const;
export type Lang = (typeof LANGS)[number]['code'];
export const langOf = (code: string | null | undefined) => LANGS.find((l) => l.code === code) ?? LANGS[0];

const files = import.meta.glob('./locales/*.txt', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
const lines = (text: string) => new Map(text.trim().split('\n').map((l) => { const at = l.indexOf('|'); return [l.slice(0, at), l.slice(at + 1).trim()] as const; }));

let current: Lang = 'en';
let exact = new Map<string, string>();
let patterns: { re: RegExp; out: string }[] = [];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function use(entries: Record<string, string>) {
  for (const [source, target] of Object.entries(entries)) {
    if (!target) continue;
    if (/\{\d\}/.test(source)) {
      // A template needs enough fixed wording, or it would match anything.
      if (source.replace(/\{\d\}/g, '').replace(/[^A-Za-z]/g, '').length < 5) continue;
      patterns.push({ re: new RegExp(`^${source.split(/\{\d\}/).map(escape).join('(.+?)')}$`), out: target });
    } else exact.set(source, target);
  }
}

/** English wording in, current language out. Unknown wording is returned unchanged. */
export function translate(text: string, depth = 0): string {
  if (current === 'en' || !text) return text;
  const s = text.replace(/\s+/g, ' ').trim();
  if (!/[A-Za-z]/.test(s)) return text;
  const wrap = (out: string) => text.replace(/^(\s*)[\s\S]*?(\s*)$/, (_m, a, b) => a + out + b);
  // Labels written in capitals (as in the illustration) share the entry for the ordinary spelling.
  const hit = exact.get(s) ?? exact.get(s[0].toUpperCase() + s.slice(1)) ?? (s === s.toUpperCase() ? exact.get(s[0] + s.slice(1).toLowerCase()) : undefined);
  if (hit) return wrap(hit);
  if (depth > 2) return text;
  const part = (x: string) => translate(x, depth + 1);
  const end = /^(.+?)([.:…]|\.\.\.)$/.exec(s);
  if (end && exact.has(end[1])) return wrap(exact.get(end[1])! + end[2]);
  if (s.includes(' · ')) return wrap(s.split(' · ').map(part).join(' · '));
  const numbered = /^(\d+\.\s+|·\s+)(.+)$/.exec(s) ?? /^()(.+?)(\s\(\d+\))$/.exec(s);
  if (numbered) { const inner = part(numbered[2]); if (inner !== numbered[2]) return wrap(numbered[1] + inner + (numbered[3] ?? '')); }
  for (const p of patterns) { const m = p.re.exec(s); if (m) return wrap(p.out.replace(/\{(\d)\}/g, (_x, i) => part(m[Number(i) + 1] ?? ''))); }
  return text;
}

// ---- applying it to the page ----
const ATTRS = ['placeholder', 'aria-label', 'title', 'data-label'];
const SKIP = 'script,style,textarea,[translate="no"]';
type Seen = { src: string; out: string };
const texts = new WeakMap<Text, Seen>();
const attrs = new WeakMap<Element, Record<string, Seen>>();
// The English wording of a node: what the app last wrote, even if we have since replaced it.
const sourceOf = (n: Text) => { const r = texts.get(n); return r && n.nodeValue === r.out ? r.src : n.nodeValue ?? ''; };
const write = (n: Text, src: string, out: string) => { texts.set(n, { src, out }); if (n.nodeValue !== out) n.nodeValue = out; };

function element(el: Element) {
  if (el.closest(SKIP)) return;
  const records = attrs.get(el) ?? {};
  for (const a of ATTRS) {
    const now = el.getAttribute(a);
    if (now === null) continue;
    const src = records[a] && records[a].out === now ? records[a].src : now;
    const out = translate(src);
    records[a] = { src, out };
    if (out !== now) el.setAttribute(a, out);
  }
  attrs.set(el, records);
  const kids = [...el.childNodes].filter((n): n is Text => n.nodeType === 3);
  if (!kids.length) return;
  const sources = kids.map(sourceOf);
  // An option with no value would send its visible words to the server, so fix the English value first.
  if (el instanceof HTMLOptionElement && (!el.hasAttribute('value') || el.dataset.auto)) { const v = sources.join(''); el.dataset.auto = '1'; if (el.getAttribute('value') !== v) el.setAttribute('value', v); }
  // React splits "3 of 4 done" into several pieces. Translate the sentence as one when nothing else sits between.
  if (kids.length > 1 && kids.length === el.childNodes.length) {
    const whole = sources.join(''), out = translate(whole);
    if (out !== whole) return void kids.forEach((n, i) => write(n, sources[i], i ? '' : out));
  }
  kids.forEach((n, i) => write(n, sources[i], translate(sources[i])));
}

function sweep(root: Node) {
  if (root.nodeType === 3) { if (root.parentElement) element(root.parentElement); return; }
  if (!(root instanceof Element)) return;
  element(root);
  root.querySelectorAll('*').forEach(element);
}

let watching = false;
function watch() {
  if (watching) return;
  watching = true;
  new MutationObserver((changes) => {
    for (const c of changes) c.type === 'childList' ? (c.target instanceof Element && element(c.target), c.addedNodes.forEach(sweep)) : c.type === 'characterData' ? sweep(c.target) : element(c.target as Element);
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  // The browser's own "fill this in" messages follow the phone's language, not the app's.
  document.addEventListener('invalid', (e) => { const f = e.target as HTMLInputElement; if (current !== 'en' && f.validity.valueMissing) f.setCustomValidity(translate('Please fill in this field.')); }, true);
  document.addEventListener('input', (e) => (e.target as HTMLInputElement).setCustomValidity?.(''), true);
  document.addEventListener('change', (e) => (e.target as HTMLInputElement).setCustomValidity?.(''), true);
}

let asked = 0;
export async function setLanguage(code: string): Promise<void> {
  const lang = langOf(code), turn = ++asked;
  const w = window as any; w.__pending = (w.__pending ?? 0) + 1;
  try {
    let entries: Record<string, string> = {}, extra: Record<string, string> = {};
    if (lang.code !== 'en') {
      const [en, own] = await Promise.all([files['./locales/en.txt'](), files[`./locales/${lang.code}.txt`]()]);
      const target = lines(own);
      entries = Object.fromEntries([...lines(en)].map(([id, source]) => [source, target.get(id) ?? '']));
      if (lang.code === 'hi' || lang.code === 'te') extra = Object.fromEntries(Object.entries(EXTRA).map(([source, v]) => [source, v[lang.code === 'hi' ? 0 : 1]]));
    }
    // Entries filled by the server (if a model key is set). The app works without them.
    const more: Record<string, string> = lang.code === 'en' ? {} : await fetch(`/api/i18n/${lang.code}`, { signal: AbortSignal.timeout(5000) }).then((r) => (r.ok ? r.json() : {})).then((j: any) => j.entries ?? {}).catch(() => ({}));
    if (turn !== asked) return;
    current = lang.code; exact = new Map(); patterns = [];
    use(more); use(extra); use(entries);
    document.documentElement.lang = lang.code;
    document.documentElement.dir = 'rtl' in lang ? 'rtl' : 'ltr';
    watch(); sweep(document.body);
  } finally { w.__pending -= 1; }
}
