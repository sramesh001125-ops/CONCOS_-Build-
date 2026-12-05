# Unfinished and simulated functionality (version 3.3)

Read this before showing the app to anyone as working software.

## Simulated
- **SMS.** No message leaves the app. Messages and reply codes are shown on screen and marked as simulated.
- **Notifications** appear inside the app only. No push, email or WhatsApp.
- **Payments.** A payment is a note typed by the employer. No money moves and nothing is checked with a bank. The worker can confirm receipt on a direct booking.
- **Sample and practice data** are invented.

## Not built
- SMS gateway, voice calls and IVR for people without smartphones. What exists is assisted registration by a mastri, employer or volunteer.
- Phone number, identity, age or certificate verification. The app says "not verified". Aadhaar is not asked for.
- GPS and road distance. Distance is a straight line between approximate centres of listed localities and towns. A place not in the list has an unknown distance and does not pass a distance filter.
- An independent grievance officer. The two parties answer each other; one appeal is recorded.
- Replacement of a worker is manual: cancel, then invite another.
- Production database. Records are in a SQLite file on one server. They survive a restart of that server, **not** the rebuilding of a cloud container such as Cloud Run or an AI Studio preview. Use the backup download, and move to a managed database before real data.
- Cloud backup, supplier sign-in, client sign-in, maintenance after handover, PIN self-reset.

## Partial
- **Piece-rate work** can be offered and accepted, but quantities are not measured, so wages are not calculated from output.
- **Weekly and monthly wages** are converted to a day figure (week / 6, month / 26) for attendance and comparison. Check this against your contract.
- **Project-linked bookings** are paid through the Wages screen. The booking itself does not turn to "paid" from there.
- **Employer verification history** shown to workers is limited to the employer's name and category.
- **Mastri permission:** if a worker allows a mastri to book for them, the mastri also sees that worker's attendance and pay records. The worker can switch this off.
- **Mastri quotations:** if a worker has allowed a mastri to book for them, an accepted quotation books that worker without a further tap. The worker is notified and can cancel.
- **Matching and "AI"** in the Exchange are rules over recorded data with plain reasons. A language model is used only if a Gemini key is set, and that path has not been run with a real key.
- **Voice** depends on the phone's browser.
- **Languages:** AI drafts, partial, not professionally reviewed. Many new Exchange screens, notification texts and match reasons are in English unless Gemini translation is switched on.

## Not tested
- On a physical phone or inside Google AI Studio.
- With many users at once, or by an independent security reviewer.
