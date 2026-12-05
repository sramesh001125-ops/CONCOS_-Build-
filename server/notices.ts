// Notifications shown inside the app. Nothing is sent to a phone from here.
import type { Router } from 'express';
import type { Db } from './db.ts';
import { route } from './core.ts';

export function notify(db: Db, userId: string, text: string, to = '', id?: string) {
  const u = db.get('user', userId);
  if (!u || u.notify === false || u.profile?.notify === false) return;
  db.put('notice', { ...(id ? { id } : {}), org: u.org, userId, text, to, at: new Date().toISOString(), read: false });
}

export function noticeRoutes(db: Db, router: Router) {
  const r = route(db, router);
  const mine = (id: string) => db.list('notice').filter((n) => n.userId === id).sort((a, b) => b.at.localeCompare(a.at));
  // A reminder the day before confirmed work, written once, when the person next opens notices.
  const remind = (user: { id: string }) => {
    const tomorrow = new Date(Date.now() + 5.5 * 3600e3 + 864e5).toISOString().slice(0, 10);
    for (const b of db.list('booking').filter((x) => x.state === 'confirmed')) {
      const job = db.get('job', b.jobId);
      if (!job || job.date !== tomorrow || (b.workerId !== user.id && job.postedBy !== user.id)) continue;
      const id = `${b.id}_${user.id}_remind`;
      if (!db.get('notice', id)) notify(db, user.id, `Reminder: ${job.title} starts tomorrow (${job.date}).`, 'bookings', id);
    }
  };
  r.get('/notices', (c) => (remind(c.user), { on: c.user.notify !== false && c.user.profile?.notify !== false, items: mine(c.user.id).slice(0, 50) }));
  r.post('/notices/read', (c) => { mine(c.user.id).filter((n) => !n.read).forEach((n) => db.put('notice', { ...n, read: true })); });
  // Opting out stops new notifications.
  r.post('/notices/settings', (c, req) => {
    const on = req.body.on === true;
    db.put('user', { ...c.user, notify: on, ...(c.user.profile ? { profile: { ...c.user.profile, notify: on } } : {}) });
    return { on };
  });
}
