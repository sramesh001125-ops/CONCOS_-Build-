import express from 'express';
import path from 'node:path';
import { openDb } from './db.ts';
import { createApp } from './app.ts';
import { mountSample } from './sample.ts';
import { recover, snapshot } from './backup.ts';

// Hosts that manage GEMINI_API_KEY themselves can be bypassed with your own key under this name.
if (process.env.BUILDCOSE_GEMINI_KEY) process.env.GEMINI_API_KEY = process.env.BUILDCOSE_GEMINI_KEY;
const file = process.env.DB_FILE || 'data/buildcose.sqlite';
const url = process.env.DATABASE_URL || undefined;
const recovered = url ? null : recover(file);
if (recovered) console.log(`Database was missing: restored ${recovered}`);
const db = await openDb(file, url);
console.log(url ? 'Records are kept in PostgreSQL.' : `Records are kept in the file ${file}. Set DATABASE_URL to keep them when this server is replaced.`);
const backUp = () => { try { db.flush(); if (!url) snapshot(file); } catch (e) { console.error('Backup failed', e); } };
backUp();
setTimeout(backUp, 60_000).unref(); // first copy soon after start, then every 10 minutes
setInterval(backUp, 10 * 60_000).unref();
const app = createApp(db, url ? null : file);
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
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { db.flush(); db.close().finally(() => process.exit(0)); });
