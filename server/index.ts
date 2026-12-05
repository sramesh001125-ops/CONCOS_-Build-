import express from 'express';
import path from 'node:path';
import { openDb } from './db.ts';
import { createApp } from './app.ts';
import { mountSample } from './sample.ts';
import { recover, snapshot } from './backup.ts';

const file = process.env.DB_FILE || 'data/buildcose.sqlite';
const recovered = recover(file);
if (recovered) console.log(`Database was missing: restored ${recovered}`);
const db = await openDb(file);
const backUp = () => { try { db.flush(); snapshot(file); } catch (e) { console.error('Backup failed', e); } };
backUp();
setTimeout(backUp, 60_000).unref(); // first copy soon after start, then every 10 minutes
setInterval(backUp, 10 * 60_000).unref();
const app = createApp(db, file);
mountSample(app);
if (process.env.NODE_ENV === 'production') {
  const dist = path.resolve('dist');
  app.use(express.static(dist));
  app.use((_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}
const port = Number(process.env.PORT ?? 3000);
app.listen(port, '0.0.0.0', () => console.log(`BuildCOSE on http://localhost:${port}`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { db.flush(); process.exit(0); });
