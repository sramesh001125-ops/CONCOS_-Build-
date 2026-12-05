// Notifications shown inside the app. Nothing is sent to a phone from here.
import type { Router } from 'express';
import type { Db } from './db.ts';
import { route } from './core.ts';

export function notify(db: Db, userId: string, text: string, to = '') {
  const u = db.get('user', userId);
  if (!u || u.notify === false || u.profile?.notify === false) return;
  db.put('notice', { org: u.org, userId, text, to, at: new Date().toISOString(), read: false });
}

export function noticeRoutes(db: Db, router: Router) {
  const r = route(db, router);
  const mine = (id: string) => db.list('notice').filter((n) => n.userId === id).sort((a, b) => b.at.localeCompare(a.at));
  r.get('/notices', (c) => ({ on: c.user.notify !== false && c.user.profile?.notify !== false, items: mine(c.user.id).slice(0, 50) }));
  r.post('/notices/read', (c) => { mine(c.user.id).filter((n) => !n.read).forEach((n) => db.put('notice', { ...n, read: true })); });
  // Opting out stops new notifications.
  r.post('/notices/settings', (c, req) => {
    const on = req.body.on === true;
    db.put('user', { ...c.user, notify: on, ...(c.user.profile ? { profile: { ...c.user.profile, notify: on } } : {}) });
    return { on };
  });
}
