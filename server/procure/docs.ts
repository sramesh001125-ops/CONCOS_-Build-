// Documents are the only source of facts. Every value carries the file, line and exact text it came from.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export interface Doc { name: string; text: string }
export interface Evidence { doc: string; line: number; quote: string }
export type Kind = 'project' | 'spec' | 'policy' | 'vendors' | 'scope' | 'bid' | 'datasheet' | 'other';

export const PROJECTS_DIR = fileURLToPath(new URL('./samples', import.meta.url));

export function kindOf(name: string): Kind {
  const n = name.toLowerCase();
  for (const k of ['project', 'spec', 'policy', 'vendors', 'scope', 'bid', 'datasheet'] as const)
    if (n.startsWith(k)) return k;
  return 'other';
}

export function checkDocs(docs: Doc[]): Doc[] {
  if (!Array.isArray(docs) || !docs.length) throw new Error('No documents given');
  if (docs.length > 40) throw new Error('Too many documents (maximum 40)');
  const seen = new Set<string>();
  return docs.map((d) => {
    if (typeof d?.name !== 'string' || !/^[A-Za-z0-9][\w.-]{0,80}\.(md|txt|csv)$/.test(d.name))
      throw new Error(`Bad document name: ${String(d?.name).slice(0, 80)} (use letters, numbers, - and .md/.txt/.csv)`);
    if (seen.has(d.name)) throw new Error(`Duplicate document: ${d.name}`);
    seen.add(d.name);
    if (typeof d.text !== 'string' || d.text.length > 100_000) throw new Error(`Document too large: ${d.name}`);
    return { name: d.name, text: d.text.replace(/\r\n?/g, '\n') };
  });
}

export function listSampleProjects(): string[] {
  return existsSync(PROJECTS_DIR) ? readdirSync(PROJECTS_DIR).sort() : [];
}

export function loadProject(id: string): Doc[] {
  if (!listSampleProjects().includes(id)) throw new Error(`Unknown sample project: ${id}`);
  const dir = join(PROJECTS_DIR, id);
  return checkDocs(readdirSync(dir).sort().map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') })));
}

export const sha = (...parts: unknown[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16);

export const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
export const norm = (s: string) => squash(s).toLowerCase().replace(/[^a-z0-9.]+/g, ' ').trim();

export interface Field { value: string; ev: Evidence; by: 'parser' | 'gemini' }

/** All "Key: value" lines, in order. */
export function keyLines(doc: Doc): { key: string; value: string; ev: Evidence }[] {
  return doc.text.split('\n').flatMap((raw, i) => {
    const m = raw.match(/^\s*[-*]?\s*([A-Za-z][^:|]{1,60}):\s*(.+?)\s*$/);
    return m ? [{ key: norm(m[1]), value: m[2], ev: { doc: doc.name, line: i + 1, quote: raw.trim() } }] : [];
  });
}

export function field(doc: Doc, ...aliases: string[]): Field | undefined {
  const hit = keyLines(doc).find((l) => aliases.includes(l.key));
  return hit && { value: hit.value, ev: hit.ev, by: 'parser' };
}

export function fields(doc: Doc, ...aliases: string[]): Field[] {
  return keyLines(doc).filter((l) => aliases.includes(l.key)).map((l) => ({ value: l.value, ev: l.ev, by: 'parser' as const }));
}

export function csv(doc: Doc): { row: Record<string, string>; ev: Evidence }[] {
  const lines = doc.text.split('\n');
  const split = (l: string) => {
    const out: string[] = [''];
    let quoted = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (c === '"') { if (quoted && l[i + 1] === '"') { out[out.length - 1] += '"'; i++; } else quoted = !quoted; }
      else if (c === ',' && !quoted) out.push('');
      else out[out.length - 1] += c;
    }
    return out.map((x) => x.trim());
  };
  const head = split(lines[0] ?? '').map((h) => h.toLowerCase());
  return lines.slice(1).flatMap((l, i) => {
    if (!l.trim()) return [];
    const cells = split(l);
    return [{ row: Object.fromEntries(head.map((h, j) => [h, cells[j] ?? ''])), ev: { doc: doc.name, line: i + 2, quote: l.trim() } }];
  });
}

export function number(s: string | undefined): number | undefined {
  const m = s?.replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  if (!m) return undefined;
  const unit = /\bcrore\b/i.test(s!) ? 1e7 : /\blakh\b/i.test(s!) ? 1e5 : /\bmillion\b/i.test(s!) ? 1e6 : 1;
  return Number(m[0]) * unit;
}

export function isoDate(s: string | undefined): string | undefined {
  const m = s?.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (!m) return undefined;
  const d = new Date(`${m[0]}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(m[0]) ? m[0] : undefined;
}

export const addWeeks = (date: string, weeks: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + weeks * 7 * 86400000).toISOString().slice(0, 10);
export const weeksBetween = (a: string, b: string) =>
  Math.round(((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / (7 * 86400000)) * 10) / 10;
