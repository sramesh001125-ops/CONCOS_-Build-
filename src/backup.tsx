import { useEffect, useState } from 'react';
import { api, useData, useAct, useApp, SAMPLE } from './ui.tsx';

// The owner's device keeps one copy per company. A copy is never replaced by one with fewer records
// or by another company, so an emptied server cannot wipe the full copy.
const idb = <T,>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('buildcose-backup', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('copies');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('copies', mode);
      const req = run(tx.objectStore('copies'));
      tx.oncomplete = () => { open.result.close(); resolve(req.result); };
      tx.onerror = () => reject(tx.error);
    };
  });
const read = (key: string) => idb<any>('readonly', (s) => s.get(key));
const copiesFor = async (phone: string) => {
  const all = await idb<any[]>('readonly', (s) => s.getAll());
  return all.filter((c) => c.phone === phone).sort((a, b) => b.records.length - a.records.length);
};
const write = (key: string, v: unknown) => idb('readwrite', (s) => s.put(v, key));

export async function copyToDevice(phone: string) {
  const data = await api('/backup/export');
  const key = `${phone}|${data.orgId}`;
  const old = await read(key);
  if (!old || data.records.length >= old.records.length) await write(key, { ...data, phone });
}

/** Runs while the owner has the app open. */
export function useAutoBackup(user: any) {
  useEffect(() => {
    if (SAMPLE || user?.role !== 'owner') return;
    const run = () => copyToDevice(user.phone).catch(() => {});
    run();
    const timer = window.setInterval(run, 2 * 60_000);
    const hidden = () => { if (document.visibilityState === 'hidden') run(); };
    document.addEventListener('visibilitychange', hidden);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', hidden); };
  }, [user?.id]);
}

export function Backup() {
  const { user, say } = useApp(); const act = useAct();
  const [status, reload] = useData(user.role === 'owner' ? '/backup/status' : null);
  const [copies, setCopies] = useState<any[]>([]);
  const refresh = () => { if (!SAMPLE) copiesFor(user.phone).then(setCopies).catch(() => {}); };
  useEffect(() => { if (!SAMPLE && user.role === 'owner') copyToDevice(user.phone).catch(() => {}).then(refresh); }, []);
  const when = (s?: string | null) => (s ? new Date(s).toLocaleString('en-IN') : 'not yet');
  const save = () => act(async () => {
    const data = await api('/backup/export');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = `buildcose-backup-${data.at.slice(0, 10)}.json`; a.click();
  }, 'Backup file made');
  const restore = (data: any) => act(async () => { const r = await api('/backup/restore', data); say(`Restored ${r.added} records; ${r.skipped} already there or not restorable`); reload(); }, 'Restore finished');
  return <>
    <div className="card"><h3>Copies on the server</h3>{status?.serverCopies ?? 0} copies, last {when(status?.lastServerCopy)}.<br /><small>Made automatically every 10 minutes when something changed.</small></div>
    <div className="card"><h3>Copy on this device</h3>{!copies.length && 'No copy yet.'}
      {copies.map((c) => <div key={c.orgId} className="row"><span>{c.org}: records {c.records.length}, saved {when(c.at)}</span><button className="alt" onClick={() => restore(c)}>Restore this copy</button></div>)}
      <small>Made automatically while you, the owner, have the app open.</small>
      <div className="row"><button onClick={() => act(async () => { await copyToDevice(user.phone); refresh(); }, 'Copied to this device')}>Copy now</button></div></div>
    <div className="card"><h3>Backup file</h3><div className="row"><button onClick={save}>Download backup file</button></div>
      <label>Restore from a file<input type="file" accept="application/json,.json" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { restore(JSON.parse(await f.text())); } catch { say('This is not a backup file'); } }} /></label></div>
    <p className="hint">Restore only adds what is missing; it never overwrites. Team sign-ins and PINs are not in the backup: add the team again, then choose the store persons again. Labour exchange records are not included.</p>
    <p className="hint">{status?.database === 'postgresql' ? 'Records are kept in an external PostgreSQL database. Its own backups are managed by the database provider; keep a file copy too.' : 'No external database is connected. On cloud hosting this server and its copies can be lost, so keep the device copy or a file.'}</p>
  </>;
}
