// SQLite (sql.js, no native build). One document table; swap this file to move to PostgreSQL or Firestore.
import initSqlJs from 'sql.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export type Doc = { id: string; org: string; version: number; [k: string]: any };

export async function openDb(file: string | null) {
  const SQL = await initSqlJs();
  const sql = file && fs.existsSync(file) ? new SQL.Database(fs.readFileSync(file)) : new SQL.Database();
  sql.run('CREATE TABLE IF NOT EXISTS docs(kind TEXT, id TEXT, org TEXT, json TEXT, PRIMARY KEY(kind,id))');
  let dirty = false;
  const flush = () => {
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
      sql.run('INSERT OR REPLACE INTO docs VALUES(?,?,?,?)', [kind, id, next.org, JSON.stringify(next)]);
      dirty = true; return next;
    },
    del(kind: string, id: string) { sql.run('DELETE FROM docs WHERE kind=? AND id=?', [kind, id]); dirty = true; },
  };
  return db;
}
export type Db = Awaited<ReturnType<typeof openDb>>;
