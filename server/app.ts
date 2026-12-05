import express from 'express';
import type { Db } from './db.ts';
import { HttpError } from './core.ts';
import { authRoutes } from './auth.ts';
import { constructionRoutes } from './construction.ts';
import { rozgarRoutes } from './rozgar.ts';
import { operationsRoutes } from './operations.ts';
import { agentRoutes } from './agent/orchestrator.ts';
import { mountMcp } from './agent/mcp.ts';
import { registerRoutes } from './registers.ts';
import { procureRoutes } from './procure/routes.ts';
import { practiceRoutes } from './practice.ts';
import { storesRoutes } from './stores.ts';
import { backupRoutes } from './backup.ts';
import { dashboardRoutes } from './dashboard.ts';
import { translateRoutes } from './translate.ts';
import { accountRoutes } from './accounts.ts';
import { noticeRoutes } from './notices.ts';
import { addaRoutes } from './addas.ts';
import { photoRoutes } from './photos.ts';
import { measureRoutes } from './measure.ts';
import { portalRoutes } from './portal.ts';
import { paymentRoutes } from './payments.ts';

export function createApp(db: Db, file: string | null = null) {
  const app = express();
  app.use((_req, res, next) => { res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer'); next(); });
  app.use('/api/backup/restore', express.json({ limit: '8mb' }));
  app.use('/api/procure', express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '1mb' }));
  // Slows scripted sign-up and PIN guessing from one address. Counts are per server process.
  const hits = new Map<string, { n: number; until: number }>();
  app.use('/api/auth', (req, res, next) => {
    const now = Date.now(), key = req.ip ?? '', h = hits.get(key);
    const n = h && h.until > now ? h.n + 1 : 1;
    hits.set(key, { n, until: n === 1 ? now + 10 * 60e3 : h!.until });
    if (hits.size > 5000) hits.clear();
    if (n > Number(process.env.AUTH_LIMIT || 200)) return void res.status(429).json({ error: 'Too many requests. Try again in a few minutes.' });
    next();
  });
  // With PostgreSQL, a reply leaves only after the change it reports has been committed.
  if (db.remote) app.use(['/api', '/mcp'], (_req, res, next) => {
    db.healthy().then(() => {
      const send = res.json.bind(res);
      res.json = (body: unknown) => {
        db.persisted().then(() => send(body), (e) => { console.error('Database save failed', e.message); res.status(503); send({ error: 'Not saved: the database could not be reached. Try again.' }); });
        return res;
      };
      next();
    }, () => { res.status(503).json({ error: 'The database cannot be reached. Try again shortly.' }); });
  });
  mountMcp(app, db);
  const api = express.Router();
  app.use('/api', (req, _res, next) => { req.body ??= {}; next(); }, api);
  authRoutes(db, api); constructionRoutes(db, api); rozgarRoutes(db, api); operationsRoutes(db, api); agentRoutes(db, api); storesRoutes(db, api); backupRoutes(db, api, file); registerRoutes(db, api); procureRoutes(db, api); practiceRoutes(db, api); dashboardRoutes(db, api); translateRoutes(db, api); accountRoutes(db, api); noticeRoutes(db, api); addaRoutes(db, api); measureRoutes(db, api); photoRoutes(db, api); portalRoutes(db, api); paymentRoutes(db, api);
  api.use((_req, res) => { res.status(404).json({ error: 'Not found' }); });
  app.use('/api', (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    // Rule violations carry plain messages; anything unexpected is logged, not shown.
    const known = err instanceof HttpError || /^(Invalid|Work to date|Deductions)/.test(err?.message ?? '');
    if (!known) console.error(err);
    res.status(err.status ?? (known ? 400 : 500)).json({ error: known || err.status ? err.message : 'Something went wrong' });
  });
  return app;
}
