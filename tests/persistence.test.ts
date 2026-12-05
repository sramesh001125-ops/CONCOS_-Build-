// Records must survive replacing the server. Needs a real PostgreSQL: set TEST_DATABASE_URL to an empty test database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { openDb } from '../server/db.ts';
import { createApp } from '../server/app.ts';

const url = process.env.TEST_DATABASE_URL;
const start = async () => {
  const db = await openDb(null, url);
  const server = createApp(db).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as any).port}/api`;
  const call = async (p: string, body?: unknown, token?: string) => {
    const res = await fetch(base + p, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: (await res.json()) as any };
  };
  return { db, call, stop: async () => { server.closeAllConnections(); server.close(); await db.close(); } };
};

test('a replacement server finds the records; a failed save is reported, not hidden', { skip: !url && 'TEST_DATABASE_URL is not set' }, async () => {
  const admin = new pg.Client({ connectionString: url }); await admin.connect();
  await admin.query('DROP TABLE IF EXISTS buildcose_docs');
  const first = await start();
  const reg = await first.call('/auth/register-org', { orgName: 'Durable Co', name: 'Owner', phone: '9600000001', pin: '123456' });
  assert.equal(reg.status, 200);
  const made = await first.call('/projects', { name: 'Kept', client: 'C', site: 'Miyapur', start: '2026-12-01', end: '2027-01-01', value: 1000, template: 'Residential' }, reg.data.token);
  assert.equal(made.status, 200);
  // Committed before the reply, without any shutdown step.
  assert.equal((await admin.query("SELECT 1 FROM buildcose_docs WHERE kind='project'")).rowCount, 1);
  await first.stop();

  const second = await start();
  const list = await second.call('/projects', undefined, reg.data.token);
  assert.deepEqual([list.status, list.data.map((p: any) => p.name)], [200, ['Kept']], 'same sign-in, same project, no local file');

  // Make the database refuse writes to projects, then allow them again.
  await admin.query("ALTER TABLE buildcose_docs ADD CONSTRAINT no_new CHECK (kind <> 'project') NOT VALID");
  const refused = await second.call('/projects', { name: 'Lost', client: 'C', site: 'Miyapur', start: '2026-12-01', end: '2027-01-01', value: 1, template: 'Residential' }, reg.data.token);
  assert.equal(refused.status, 503);
  await admin.query('ALTER TABLE buildcose_docs DROP CONSTRAINT no_new');
  assert.deepEqual((await second.call('/projects', undefined, reg.data.token)).data.map((p: any) => p.name), ['Kept'], 'the unsaved record is not shown as saved');
  await second.stop(); await admin.end();
});
