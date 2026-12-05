# Deployment, backup and recovery (version 4.0)

## Run
Node 20 or later. `npm install && npm run build && npm start`. Serves on `PORT` (default 3000).

## Settings (set as secrets in the hosting service; never put them in GitHub or a chat)
| Name | Purpose | If not set |
|---|---|---|
| DATABASE_URL | PostgreSQL address for permanent storage | a file on the server: **lost when the server is rebuilt** |
| DATA_KEY | encrypts payment preferences | stored as typed |
| ADMIN_PHONE | account allowed to verify labour addas | no one can |
| GEMINI_API_KEY | optional model for documents and translation | rules only |
| GEMINI_MODEL, GEMINI_PRICE_IN, GEMINI_PRICE_OUT | model choice and cost figures | defaults |
| AVAIL_EXPIRY_HOUR | hour at which daily availability ends | 20 |
| AUTH_LIMIT | sign-in requests per address per 10 minutes | 200 |
| DB_FILE | path of the file database | data/ |

Run **one** instance only. Keep DATA_KEY safe: without it the encrypted preferences cannot be read.

## Permanent database
Create a PostgreSQL database with any provider, set `DATABASE_URL`, restart. The app creates its table. If that database is empty and a local file has records, they are imported once. The Backup screen shows which storage is in use.

## Backup
- Owner: Backup → Download backup file (the company's records). Restore adds missing records; it never overwrites or deletes.
- Not in that file: sign-ins, payment preferences, labour addas, site photos.
- File storage also makes automatic copies on the same server. With PostgreSQL, use the provider's backups and test restoring them.

## Tested
Restart on the same file, restore of a downloaded copy, and a replacement server on a local PostgreSQL 16. Not tested on a hosted database or inside Google AI Studio.
