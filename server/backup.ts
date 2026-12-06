// Backup: (1) rotating copies on the server disk, (2) a copy of the owner's organisation that the
// owner's device keeps and can restore. Neither is cloud storage: a cloud restart can still remove server copies.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import type { Router } from 'express';
import type { Db, Doc } from './db.ts';
import { route, allow, audit, bad, type Ctx } from './core.ts';
import { REGISTERS } from '../shared/registers.ts';

export const KINDS = ['project', 'boq', 'worker', 'attendance', 'payment', 'paybatch', 'period', 'vendor', 'milestones', 'bill', 'measure', 'enquiry', 'grant', 'remark', 'entry', 'account', 'budget', 'saved', 'job', 'booking', 'team', 'lquote', 'complaint', 'notice', 'dpr', 'storeSetup', 'indent', 'move', ...REGISTERS.map((r) => `r_${r.key}`), 'agentSettings', 'agentMessage', 'audit'];
const KEEP = 48;

const copies = (dir: string) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => /^buildcose-.*\.sqlite$/.test(n)).sort() : []);

/** Copies the database file if it changed since the last copy. Returns the copy name. */
export function snapshot(file: string): string | null {
  if (!fs.existsSync(file)) return null;
  const dir = path.join(path.dirname(file), 'backups');
  const last = copies(dir).at(-1);
  if (last && fs.statSync(path.join(dir, last)).mtimeMs >= fs.statSync(file).mtimeMs) return null;
  fs.mkdirSync(dir, { recursive: true });
  const name = `buildcose-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`;
  fs.copyFileSync(file, path.join(dir, name));
  for (const old of copies(dir).slice(0, -KEEP)) fs.unlinkSync(path.join(dir, old));
  return name;
}

/** If the main file is missing, bring back the newest copy. */
export function recover(file: string): string | null {
  const dir = path.join(path.dirname(file), 'backups');
  const last = copies(dir).at(-1);
  if (fs.existsSync(file) || !last) return null;
  fs.copyFileSync(path.join(dir, last), file);
  return last;
}

export function backupRoutes(db: Db, router: Router, file: string | null) {
  const r = route(db, router);
  const mine = (c: Ctx) => db.byOrg(c.user.org).filter((x) => KINDS.includes(x.kind));
  r.get('/backup/status', (c) => {
    allow(c.user, 'owner');
    const list = file ? copies(path.join(path.dirname(file), 'backups')) : [];
    const last = list.at(-1);
    return { serverCopies: list.length, lastServerCopy: last ? fs.statSync(path.join(path.dirname(file!), 'backups', last)).mtime.toISOString() : null, records: mine(c).length, cloud: false, database: db.remote ? 'postgresql' : 'file' };
  });
  // Everything of this organisation. No sign-in details, PINs, sessions or confirmation codes.
  r.get('/backup/export', (c) => {
    allow(c.user, 'owner');
    const records = mine(c).map(({ kind, doc }) => {
      const { codes, tries, startCode, ...rest } = doc;
      return { kind, doc: rest };
    });
    return { app: 'ConCOS', format: 1, org: db.get('org', c.user.org)?.name ?? '', orgId: c.user.org, at: new Date().toISOString(), records };
  });
  // Adds records that are missing. It never overwrites or deletes.
  r.post('/backup/restore', (c, req) => {
    allow(c.user, 'owner');
    const b = req.body;
    if (!['ConCOS', 'BuildCOSE'].includes(b?.app) || b.format !== 1 || !Array.isArray(b.records) || b.records.length > 50000) bad('This is not a ConCOS backup file');
    let added = 0, skipped = 0;
    for (const x of b.records) {
      const d = x?.doc as Doc;
      if (!KINDS.includes(x?.kind) || x.kind === 'audit' || !d || typeof d !== 'object' || typeof d.id !== 'string' || d.id.length > 200) { skipped++; continue; }
      if (db.get(x.kind, d.id)) { skipped++; continue; }
      // Codes are not kept in backups: a confirmed booking gets a new start code.
      const extra = x.kind === 'move' ? { codes: {}, tries: {}, status: d.status === 'pending' ? 'cancelled' : d.status } : x.kind === 'booking' && d.state === 'confirmed' ? { startCode: crypto.randomInt(1000, 9999).toString() } : {};
      db.put(x.kind, { ...d, ...extra, org: c.user.org, restored: true });
      added++;
    }
    audit(db, c.user, 'backup.restored', c.user.org, null, { added, skipped, from: String(b.at ?? '').slice(0, 30) });
    return { added, skipped };
  });
}
