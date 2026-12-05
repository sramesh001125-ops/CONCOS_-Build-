// Fills screen wording the bundled files do not cover, using Gemini, once per language, and keeps it.
// Only fixed wording from shared/strings.json is ever sent: no names, records or anything a person typed.
import fs from 'node:fs';
import type { Router } from 'express';
import type { Db } from './db.ts';
import { gemini, type Generate } from './procure/llm.ts';

const NAMES: Record<string, string> = { hi: 'Hindi', te: 'Telugu', ta: 'Tamil', ml: 'Malayalam', kn: 'Kannada', mr: 'Marathi', bn: 'Bengali', gu: 'Gujarati', pa: 'Punjabi (Gurmukhi)', or: 'Odia', ur: 'Urdu' };
export const catalogue = (): string[] => JSON.parse(fs.readFileSync(new URL('../shared/strings.json', import.meta.url), 'utf8'));
const slots = (s: string) => (s.match(/\{\d\}/g) ?? []).sort().join();

const SCHEMA = { type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: { i: { type: 'integer' }, t: { type: 'string' } }, required: ['i', 't'] } } }, required: ['items'] };
export async function translateBatch(generate: Generate, language: string, batch: string[]): Promise<Record<string, string>> {
  const r = await generate(`Translate these user-interface strings of a construction management and employment app into natural, plain ${language} that a site worker or small contractor in India would understand. Not word for word. Keep "BuildCOSE", "RaMYOS", "BOQ", "SMS", "PDF" and every placeholder like {0} exactly as written. Return each item's index and translation.\n${JSON.stringify(batch.map((s, i) => ({ i, s })))}`);
  const out: Record<string, string> = {};
  for (const x of JSON.parse(r.text).items ?? []) {
    const source = batch[x.i];
    // A translation that loses a number or name placeholder is thrown away.
    if (source && typeof x.t === 'string' && x.t.trim() && x.t.length < source.length * 4 + 40 && slots(x.t) === slots(source)) out[source] = x.t.trim();
  }
  return out;
}

export function translateRoutes(db: Db, router: Router, make: () => Generate | undefined = () => gemini(SCHEMA)) {
  const running = new Set<string>();
  const stored = (lang: string) => db.list('i18n', '_').filter((d) => d.lang === lang);
  const fill = async (lang: string, generate: Generate) => {
    running.add(lang);
    try {
      const have = new Set(stored(lang).flatMap((d) => Object.keys(d.entries)));
      const todo = catalogue().filter((s) => !have.has(s));
      for (let n = 0; n < todo.length; n += 60) {
        const entries = await translateBatch(generate, NAMES[lang], todo.slice(n, n + 60));
        db.put('i18n', { org: '_', lang, entries }); db.flush();
      }
    } catch (e: any) { console.error(`translation ${lang}: ${e.message}`); }
    finally { running.delete(lang); }
  };
  let tried: Record<string, number> = {};
  router.get('/i18n/:lang', (req, res) => {
    const lang = String(req.params.lang);
    if (!Object.hasOwn(NAMES, lang)) return void res.status(404).json({ error: 'Unknown language' });
    const generate = make();
    // At most one attempt per language per hour, so a failing or partial run cannot spend without limit.
    if (generate && !running.has(lang) && Date.now() - (tried[lang] ?? 0) > 3600e3) { tried[lang] = Date.now(); void fill(lang, generate); }
    res.json({ entries: Object.assign({}, ...stored(lang).map((d) => d.entries)), filling: running.has(lang) });
  });
}
