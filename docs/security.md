# Security and data integrity report (version 4.0)

Run on 2026-12-06. Automated tests and a dependency audit by the developer. **No independent security review or penetration test has been done.**

## Checked, with the test that checks it
| Control | Result | Test file |
|---|---|---|
| One company cannot read another's records (answers "not found") | Pass | acceptance, exchange, payments, portal, procurement, mcp |
| Role limits, including money records | Pass | acceptance, portal |
| Maker cannot approve own register record or measurement | Pass | acceptance, acceptance report no. 29 |
| Repeated approval or payment does not run twice | Pass | acceptance, payments |
| No negative stock; two persons confirm a stock movement | Pass | acceptance |
| No double booking of a worker | Pass | exchange |
| Worker phone and account details hidden from others | Pass | exchange, payments |
| Mastri sees pay or attendance only with consent | Pass | exchange |
| Client and consultant see only the shared project, no costs | Pass | portal |
| PIN stored as a salted hash; five wrong tries lock for 15 minutes | Pass | security |
| Recovery code works once and ends old sessions | Pass | security |
| Request limit on sign-in and sign-up | Pass | security |
| MCP needs sign-in and has no approve, pay or order tool | Pass | mcp |
| A save that fails in PostgreSQL is reported, not hidden | Pass | persistence |
| `npm audit` of dependencies | 0 known vulnerabilities on the run date | |

## Weaknesses to fix before real use
- Phone numbers are not verified, so anyone can register with a number that is not theirs. This matters for client and consultant access, which is granted by mobile number.
- Payment preferences are encrypted only when `DATA_KEY` is set. Other records, including photos and phone numbers, are not encrypted by the app.
- PINs are six digits or more; there is no second factor.
- Sign-in token is kept in browser storage.
- Request limits and lockouts are counted per server process and reset on restart. Behind a proxy all visitors may share one address.
- The audit log can be changed by anyone with database access.
- No account deletion, data retention rules or breach procedure. The privacy policy is a draft.
- Only one server instance may run against a database.
- Company-wide roles: no per-project permissions.
