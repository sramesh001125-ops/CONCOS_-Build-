// Recovery code, PIN change, owner reset and request limiting.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.ts';
import { createApp } from '../server/app.ts';

let server: any, base = '';
before(async () => { server = createApp(await openDb(null)).listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}/api`; });
after(() => { server.closeAllConnections(); server.close(); });
async function call(p: string, body?: unknown, token?: string) {
  const res = await fetch(base + p, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: (await res.json()) as any };
}
const ok = async (p: string, b?: unknown, t?: string) => { const r = await call(p, b, t); assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.data)}`); return r.data; };

test('recovery code resets a forgotten PIN once, and old sessions end', async () => {
  const phone = '9500100001';
  const first = await ok('/auth/register-public', { role: 'supplier', name: 'S', phone, pin: '123456' });
  assert.equal((await call('/auth/recovery-code', { current: '000000' }, first.token)).status, 403);
  const { code } = await ok('/auth/recovery-code', { current: '123456' }, first.token);
  const me = await ok('/me', undefined, first.token);
  assert.ok(!JSON.stringify(me).includes('recovery') && !JSON.stringify(me).includes('pin'));
  assert.equal((await call('/auth/recover', { phone, code: 'AAAA-BBBB-CCCC-DDDD', pin: '654321' })).status, 401);
  await ok('/auth/recover', { phone, code, pin: '654321' });
  assert.equal((await call('/me', undefined, first.token)).status, 401);
  assert.equal((await call('/auth/recover', { phone, code, pin: '111111' })).status, 401, 'a code works once');
  await ok('/auth/login', { phone, pin: '654321' });
});

test('only the owner can reset a PIN, and only inside the company', async () => {
  const a = (await ok('/auth/register-org', { orgName: 'A', name: 'A', phone: '9500200001', pin: '123456' })).token;
  const b = (await ok('/auth/register-org', { orgName: 'B', name: 'B', phone: '9500200002', pin: '123456' })).token;
  const staff = await ok('/team', { name: 'E', phone: '9500200003', pin: '123456', role: 'engineer' }, a);
  assert.equal((await call('/team/reset-pin', { id: staff.id, pin: '999999' }, b)).status, 404);
  await ok('/team/reset-pin', { id: staff.id, pin: '999999' }, a);
  await ok('/auth/login', { phone: '9500200003', pin: '999999' });
});

test('repeated wrong PINs and too many sign-up requests are refused', async () => {
  for (let i = 0; i < 5; i++) await call('/auth/login', { phone: '9500200001', pin: '000000' });
  assert.equal((await call('/auth/login', { phone: '9500200001', pin: '123456' })).status, 429);
  let status = 0;
  for (let i = 0; i < 220 && status !== 429; i++) status = (await call('/auth/login', { phone: `95003${String(i).padStart(5, '0')}`, pin: '000000' })).status;
  assert.equal(status, 429);
});
