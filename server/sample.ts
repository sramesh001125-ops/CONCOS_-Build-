// A separate, in-memory copy of the app holding invented data, used only by the walkthrough.
// It never touches the real database, and cannot be changed after it is filled.
import type { Express } from 'express';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.ts';
import { openDb } from './db.ts';
import { CHECKS } from './agent/checks.ts';
import { seed, caller, today } from './practice.ts';

async function build() {
  const app = createApp(await openDb(null));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const call = caller((server.address() as AddressInfo).port);
  try {
    const date = today(), pin = '123456';
    const owner = (await call('/auth/register-org', { orgName: 'Sample Builders', name: 'Sample Owner', phone: '9000000001', pin })).token;
    const s = await seed(call, owner, { pin, name: 'Sample', phones: ['9000000002', '9000000003', '9000000009', '9111111111', '9222222222'] });
    // Naming the agents keeps the walkthrough off any paid model.
    await call('/agent/run', { goal: 'Morning check of everything', projectId: s.projectId, agents: CHECKS.map((a) => a.id) }, owner);
    return { app, date, tokens: { owner, worker: s.worker, hirer: s.hirer } };
  } finally { server.close(); }
}

export function mountSample(host: Express) {
  let current: ReturnType<typeof build> | null = null, builtOn = 0;
  // Rebuilt when the day changes or the 12-hour sign-in is close to expiry.
  const get = async () => {
    if (!current || Date.now() - builtOn > 6 * 3600e3 || (await current).date !== today()) { builtOn = Date.now(); current = build().catch((e) => { current = null; throw e; }); }
    return current;
  };
  host.use('/sample', async (req, res, next) => {
    try {
      const s = await get();
      if (req.path === '/tour') return void res.json(s.tokens);
      if (req.method !== 'GET') return void res.status(403).json({ error: 'This is the walkthrough. Sample data cannot be changed.' });
      s.app(req, res, next);
    } catch (e) { next(e); }
  });
}
