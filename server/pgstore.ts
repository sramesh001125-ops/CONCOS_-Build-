// Keeps the documents in PostgreSQL. Changes are written in order, each batch in one transaction.
import pg from 'pg';

export interface Row { kind: string; id: string; org: string; json: string }
export type Change = Omit<Row, 'json'> & { json: string | null };

export async function openStore(url: string, load: (rows: Row[]) => void, local: () => Row[]) {
  const pool = new pg.Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 8000, idleTimeoutMillis: 30000 });
  pool.on('error', (e) => console.error('Database connection lost', e.message));
  let pending: Change[] = [], broken = false, chain: Promise<unknown> = Promise.resolve();
  const reload = async () => { load((await pool.query('SELECT kind, id, org, json FROM buildcose_docs')).rows); };
  const write = async (batch: Change[]) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const c of batch) {
        if (c.json === null) await client.query('DELETE FROM buildcose_docs WHERE kind=$1 AND id=$2', [c.kind, c.id]);
        else await client.query('INSERT INTO buildcose_docs(kind,id,org,json) VALUES($1,$2,$3,$4) ON CONFLICT(kind,id) DO UPDATE SET org=$3, json=$4, updated_at=now()', [c.kind, c.id, c.org, c.json]);
      }
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
  };
  const save = (): Promise<void> => {
    const batch = pending.splice(0);
    const run = chain.then(async () => {
      if (broken) throw new Error('The database is not accepting changes');
      if (batch.length) await write(batch);
    });
    chain = run.catch(() => { broken = true; });
    return run;
  };
  // After a failed save the memory copy holds changes the database does not: throw them away and load again.
  const healthy = async () => { await chain; if (broken) { pending = []; await reload(); broken = false; } };

  await pool.query('CREATE TABLE IF NOT EXISTS buildcose_docs(kind TEXT, id TEXT, org TEXT NOT NULL, json TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(kind,id))');
  if (!(await pool.query('SELECT 1 FROM buildcose_docs LIMIT 1')).rowCount) { pending = local(); await save(); }
  await reload();
  return { queue: (c: Change) => { pending.push(c); }, save, healthy, close: async () => { await chain; await pool.end(); } };
}
