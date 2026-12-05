// Site photos. The phone makes them smaller before sending. They are kept with the records, not in public storage.
import type { Router } from 'express';
import type { Db } from './db.ts';
import { route, own, allow, audit, bad, str, date, STAFF, type Ctx } from './core.ts';

const SITE = ['owner', 'manager', 'engineer', 'supervisor'] as const;
const JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

export function photoRoutes(db: Db, router: Router) {
  const r = route(db, router);
  const list = (c: Ctx, pid: string) => { own(c, 'project', pid); return db.list('photo', c.user.org).filter((x) => x.projectId === pid).sort((a, b) => b.date.localeCompare(a.date))
    .map((x) => ({ id: x.id, date: x.date, caption: x.caption, data: x.data, by: x.by, shared: !!x.shared })); };
  r.get('/photos/:pid', (c, req) => { allow(c.user, ...STAFF); return list(c, String(req.params.pid)); });
  r.post('/photos/:pid', (c, req) => {
    allow(c.user, ...SITE);
    const pid = String(req.params.pid), data = String(req.body.data ?? '');
    if (!JPEG.test(data) || data.length > 400_000) bad('The photo must be a JPEG smaller than 300 KB');
    if (list(c, pid).length >= 60) bad('This project already has 60 photos, the limit of this version', 409);
    const x = db.put('photo', { org: c.user.org, projectId: pid, date: date(req.body.date, 'Date'), caption: str(req.body.caption, 'Caption', 200), data, by: c.user.name, shared: false });
    audit(db, c.user, 'photo.added', x.id, null, { caption: x.caption });
    return list(c, pid);
  });
  // Only an owner or manager decides what the client sees.
  r.post('/photo-share', (c, req) => {
    allow(c.user, 'owner', 'manager');
    const x = own(c, 'photo', req.body.id);
    db.put('photo', { ...x, shared: !x.shared });
    audit(db, c.user, 'photo.shared', x.id, null, { shared: !x.shared });
    return list(c, x.projectId);
  });
}
