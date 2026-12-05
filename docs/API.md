# Records and API (version 4.0)

All routes are under `/api`, take and return JSON, and need `Authorization: Bearer <token>` except registration and sign-in.

## Storage
One SQLite table, `docs(kind, id, org, json)`. `org` is the tenant. Every write by `put` adds a version number.

| Kind | Holds | Who can read it |
|---|---|---|
| user | account; `profile` for workers and mastris | self; employers see a card without phone or consent record |
| org, project, boq | company and projects | that company |
| worker, attendance, payment | private workforce register and wages | that company; a linked worker sees their own rows |
| job | work requirement or offer with terms | open ones: signed-in users, without company ids |
| booking | application or invitation, terms, acceptances, state | the employer, the worker, a permitted mastri |
| team | mastri membership: invited, active, declined, left; booking permission | the mastri and that worker |
| lquote | mastri labour quotation | the mastri and the employer |
| saved | saved jobs, shortlisted workers, saved searches | the person who saved |
| notice, sms | notifications and simulated SMS | the recipient |
| complaint | complaint, answer, appeal | the two parties |
| audit | who did what | that company's owner |

Newer kinds: adda; payment preferences, instructions and batches; enquiry, grant, remark (supplier and client portals); photo; measure. Others (stores, vendors, bills, accounts, registers, agent records) belong to one company.

## Sign-in and recovery
`POST /auth/register-org`, `/auth/register-public`, `/auth/login`, `/auth/logout`, `/auth/pin`, `/auth/recovery-code`, `/auth/recover`; `POST /team/reset-pin`. Limited per address.

## Company routes
| Area | Routes |
|---|---|
| Projects, BOQ, team | /projects, /boq/:pid (+ /import, /export), /milestones/:pid, /team, /practice |
| Site | /attendance, /attendance/:pid/:date, /attendance/approve, /dpr/:pid, /photos/:pid, /photo-share |
| Registers | /reg/:key/:pid, /reg-edit, /reg-step |
| Measurement and billing | /measure/:pid, /measure-step, /bills/:pid, /bill-certify, /tax-export/:pid |
| Stores and vendors | /stores/:pid and /setup, /item, /move, /indent, /register/:date; /stores/confirm, /reject, /indent-decide; /vendors; /bids/level |
| Wages and payments | /workers, /wages, /payments, /pay/prefs, /instruct, /records, /mine, /ack, /failed, /batch, /batch/approve, /batch/record, /batch/:id/sheet, /batches |
| Accounts | /accounts, /accounts/voucher, /category, /budget, /lock; /ledger, /ledger/reverse |
| Agents and procurement | /agent/run, /job/:id, /decide, /resume, /message, /settings, /overview; /procure/start, /document, /decide, /jobs, /job/:id, /samples, /plan/:pid, /plan/order |
| Portals | /supplier/profile, /item, /enquiry, /sent, /inbox, /quote, /dispatch; /suppliers; /portal/grant, /grants, /revoke, /mine, /remark, /rfi |
| Other | /me, /dashboard, /pending, /report/:pid, /audit, /i18n/:lang, /backup/status, /backup/export, /backup/restore |

MCP is at `/mcp` (see mcp.md).

## Exchange routes
| Method and path | Use |
|---|---|
| GET, POST /rozgar/profile | own work profile |
| POST /rozgar/availability `{available}` | show or hide in searches |
| GET /rozgar/workers?q,kind,skills,area,km,years,max,from,to,verified,team,certificate | employer search |
| GET /rozgar/jobs?q,skill,area,km,min,max,type,maxDays,from,employer,accommodation,transport,reach | job search |
| GET /rozgar/recommended | jobs matched to the signed-in worker, with reasons |
| POST /rozgar/jobs | post a requirement |
| GET /rozgar/match/:jobId | ranked workers with reasons (own requirement only) |
| GET, POST /rozgar/saved `{kind: job, worker or search, ref, on, name, filter, alert}` | saved items |
| POST /rozgar/apply `{jobId, workerId?}` | apply |
| POST /rozgar/request, /rozgar/invite-many | invite one or many to a requirement |
| POST /rozgar/offer, /rozgar/offer-team | offer with terms to a person or a mastri's team |
| POST /rozgar/respond `{bookingId, accept}` | the other side answers |
| POST /rozgar/action `{bookingId, action}` | start, complete, pay, received, shortlist, withdraw, cancel, noshow, rate, complain |
| GET /rozgar/bookings | own bookings |
| GET /rozgar/team; POST /rozgar/team/invite, /rozgar/team/respond | team and consent |
| POST /rozgar/assist | assisted registration |
| GET /rozgar/quotes; POST /rozgar/quote, /rozgar/quote/decide | labour quotations |
| GET /rozgar/recruitment | company recruitment dashboard |
| GET /rozgar/earnings | attendance, paid, outstanding, history |
| GET /rozgar/complaints; POST /rozgar/complaints/update | answer, appeal, close |
| GET /notices; POST /notices/read, /notices/settings `{on}` | notifications |
| GET /rozgar/sms; POST /rozgar/sms-reply | SMS simulator |
| GET /addas; POST /addas, /addas/verify | labour addas |
| POST /rozgar/day | daily availability, with expiry |

## Booking states
applied or requested (waitlisted if full) → confirmed → started → completed → paid → closed. Or declined, withdrawn, cancelled, no-show. A pending booking past its dates shows as expired.

## Rules enforced by the server
- The side that did not start the request is the one that accepts.
- No confirmation if places are filled, dates overlap another booking, or the worker blocked those dates.
- A mastri acts for a member only with that member's permission.
