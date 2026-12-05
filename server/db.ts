// SQLite (sql.js, no native build). One document table.
// With a PostgreSQL address, SQLite is only the working copy in memory: every change is committed to PostgreSQL
// before the reply is sent, and a new server loads everything back. One running server at a time.
import initSqlJs from 'sql.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { openStore } from './pgstore.ts';

export type Doc = { id: string; org: string; version: number; [k: string]: any };

export async function openDb(file: string | null, url?: string) {
  const SQL = await initSqlJs();
  const sql = file && fs.existsSync(file) ? new SQL.Database(fs.readFileSync(file)) : new SQL.Database();
  sql.run('CREATE TABLE IF NOT EXISTS docs(kind TEXT, id TEXT, org TEXT, json TEXT, PRIMARY KEY(kind,id))');
  const insert = (kind: string, id: string, org: string, json: string) => sql.run('INSERT OR REPLACE INTO docs VALUES(?,?,?,?)', [kind, id, org, json]);
  const store = url ? await openStore(url, (all) => { sql.run('DELETE FROM docs'); for (const r of all) insert(r.kind, r.id, r.org, r.json); }, () => {
    // First start on an empty database: carry over what the local file already holds.
    const res = sql.exec('SELECT kind, id, org, json FROM docs')[0];
    return (res?.values ?? []).map(([kind, id, org, json]) => ({ kind: String(kind), id: String(id), org: String(org), json: String(json) }));
  }) : null;
  let dirty = false;
  const flush = () => {
    if (store) { store.save().catch((e) => console.error('Database save failed', e.message)); return; }
    if (!file || !dirty) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', Buffer.from(sql.export()));
    fs.renameSync(file + '.tmp', file);
    dirty = false;
  };
  const rows = (q: string, p: any[]) => {
    const s = sql.prepare(q); s.bind(p);
    const out: Doc[] = [];
    while (s.step()) out.push(JSON.parse(String(s.getAsObject().json)));
    s.free(); return out;
  };
  const db = {
    flush,
    remote: !!store,
    persisted: () => store?.save() ?? Promise.resolve(),
    healthy: () => store?.healthy() ?? Promise.resolve(),
    close: async () => { await store?.close(); },
    id: () => crypto.randomUUID(),
    get: (kind: string, id: string): Doc | undefined => rows('SELECT json FROM docs WHERE kind=? AND id=?', [kind, id])[0],
    list: (kind: string, org?: string): Doc[] => org === undefined
      ? rows('SELECT json FROM docs WHERE kind=?', [kind])
      : rows('SELECT json FROM docs WHERE kind=? AND org=?', [kind, org]),
    byOrg(org: string): { kind: string; doc: Doc }[] {
      const s = sql.prepare('SELECT kind, json FROM docs WHERE org=?'); s.bind([org]);
      const out: { kind: string; doc: Doc }[] = [];
      while (s.step()) { const r = s.getAsObject(); out.push({ kind: String(r.kind), doc: JSON.parse(String(r.json)) }); }
      s.free(); return out;
    },
    put(kind: string, doc: Partial<Doc> & { org: string }): Doc {
      const id = doc.id ?? db.id();
      const prev = db.get(kind, id);
      const next = { ...prev, ...doc, id, version: (prev?.version ?? 0) + 1 } as Doc;
      const json = JSON.stringify(next);
      insert(kind, id, next.org, json);
      store?.queue({ kind, id, org: next.org, json });
      dirty = true; return next;
    },
    del(kind: string, id: string) { sql.run('DELETE FROM docs WHERE kind=? AND id=?', [kind, id]); store?.queue({ kind, id, org: '', json: null }); dirty = true; },
  };
  return db;
}
export type Db = Awaited<ReturnType<typeof openDb>>;
