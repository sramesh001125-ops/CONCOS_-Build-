// Labour Addas: real gathering places and their digital counterparts. Nothing here is verified unless an administrator says so.
import type { Router } from 'express';
import type { Db, Doc } from './db.ts';
import { route, allow, audit, bad, str, num, type Ctx } from './core.ts';
import { notify } from './notices.ts';
import { freshDay, availableOn } from '../shared/exchange.ts';

export const isAdmin = (user: { phone?: string }) => !!process.env.ADMIN_PHONE && user.phone === process.env.ADMIN_PHONE;

export function addaRoutes(db: Db, router: Router) {
  const r = route(db, router);
  const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const list = (c: Ctx) => {
    const day = today(), workers = db.list('user').filter((u) => u.profile && u.profile.searchable !== false && u.profile.available);
    const jobs = db.list('job').filter((j) => j.open && !j.direct);
    return { admin: isAdmin(c.user), addas: db.list('adda').map((a) => ({
      id: a.id, addaNo: a.addaNo, name: a.name, country: a.country, state: a.state, district: a.district, city: a.city, locality: a.locality, landmark: a.landmark,
      lat: a.lat, lon: a.lon, hours: a.hours, categories: a.categories, coordinator: a.coordinator, status: a.status,
      availableToday: workers.filter((w) => freshDay(w.profile.day)?.addaId === a.id && availableOn(w.profile, day)).length,
      members: workers.filter((w) => (w.profile.addas ?? []).includes(a.id)).length,
      openWork: jobs.filter((j) => j.addaId === a.id || j.area.toLowerCase() === a.locality.toLowerCase()).length,
    })).sort((a, b) => a.name.localeCompare(b.name)) };
  };
  r.get('/addas', (c) => list(c));
  r.post('/addas', (c, req) => {
    allow(c.user, 'owner', 'manager', 'supervisor', 'mastri', 'hirer');
    const b = req.body, name = str(b.name, 'Adda name', 100), locality = str(b.locality, 'Locality', 80), city = str(b.city, 'City', 80);
    if (db.list('adda').some((a) => a.name.toLowerCase() === name.toLowerCase() && a.city.toLowerCase() === city.toLowerCase())) bad('This adda is already listed', 409);
    const optional = (v: unknown, n = 100) => String(v ?? '').trim().slice(0, n);
    const lat = b.lat === undefined || b.lat === '' ? null : num(b.lat, 'Latitude', -90, 90);
    const lon = b.lon === undefined || b.lon === '' ? null : num(b.lon, 'Longitude', -180, 180);
    const id = db.id();
    db.put('adda', { id, org: '-', addaNo: `BC-A-${id.slice(0, 6).toUpperCase()}`, name, locality, city, country: optional(b.country) || 'India', state: str(b.state, 'State', 80), district: str(b.district, 'District', 80),
      landmark: optional(b.landmark), lat, lon, hours: optional(b.hours, 60) || 'Not stated', categories: optional(b.categories, 200), coordinator: optional(b.coordinator), status: 'user-reported', proposedBy: c.user.id });
    audit(db, c.user, 'adda.proposed', id, null, { name, city });
    return list(c);
  });
  // Only the platform administrator, named by the ADMIN_PHONE setting, can mark a place verified.
  r.post('/addas/verify', (c, req) => {
    if (!isAdmin(c.user)) bad('Only the platform administrator can verify an adda', 403);
    const a = (db.get('adda', str(req.body.id, 'Adda')) ?? bad('Adda not found', 404)) as Doc;
    if (a.status === 'demonstration') bad('A demonstration place cannot be marked as verified', 409);
    db.put('adda', { ...a, status: req.body.verified === false ? 'user-reported' : 'verified', verifiedBy: c.user.name, verifiedAt: new Date().toISOString() });
    audit(db, c.user, 'adda.verification', a.id, { status: a.status }, null);
    if (a.proposedBy) notify(db, a.proposedBy, `Labour adda ${a.name} was reviewed.`, 'addas');
    return list(c);
  });
}
