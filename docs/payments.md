# Payment integration readiness (version 4.0)

“UPI and bank transfer payment records are supported. Automated payment execution requires integration with an authorised payment provider and is not live in this demonstration.”

## Works now
Preferences (masked), instruction with UPI link or bank details, weekly batches with approval and an export sheet, manual record with reference, duplicate-reference refusal, worker acknowledgement, failure and reversal, accounting entries.

Statuses: instruction (nothing paid) → recorded by employer → acknowledged by worker, or disputed, or failed.

## Not built
A payout provider connector, provider configuration screen, signed callbacks, bank reconciliation by statement, evidence file attachment.

## To connect a provider later
1. Contract with an authorised payout provider and complete its checks.
2. Keep keys in server environment variables only.
3. Add a server module that sends an approved batch with one idempotency key per line.
4. Accept callbacks only with a verified signature; add a status "confirmed by provider", separate from the manual ones.
5. Test in the provider's sandbox, including failures and repeated callbacks, before enabling.
A gateway that collects money and a service that pays wages are separate integrations.
