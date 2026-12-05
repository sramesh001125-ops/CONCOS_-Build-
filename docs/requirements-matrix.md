# Requirement-by-requirement matrix (version 4.0)

Section numbers follow the v4.0 master prompt. "Tested" means automated tests of the server behaviour; it does not mean users have tried it.

| Status | Count |
|---|---|
| Implemented and tested | 45 |
| Implemented but untested | 2 |
| Partially implemented | 19 |
| Simulated | 1 |
| Integration-ready but not connected | 1 |
| Blocked | 1 |
| Not implemented | 24 |

## Please know

- SMS is simulated. No message leaves the app.
- Voice input uses the browser. It is not a telephone or IVR service.
- Phone numbers, identity, age, certificates and registration numbers are not verified.
- Distances are straight lines between approximate area centres. There is no GPS or road distance.
- Wage payments are made outside BuildCOSE and recorded by a person. No payment provider is connected.
- Records are permanent only when the host is given a PostgreSQL address (DATABASE_URL). Without it, rebuilding the server loses them.
- Translations are partial AI drafts that a native speaker has not reviewed. Many newer screens are in English.
- A mastri can book a worker only inside an authority that the worker gave and can withdraw.
- Not tested on physical phones, with many users at once, or by an independent security reviewer.

## 3, 5 Stakeholders and dashboards

| Capability | Status | Note |
|---|---|---|
| Company, worker, mastri and hirer workspaces | Implemented and tested | Access rules tested on the server; screens checked by automated layout runs, not by users |
| Supplier, client and consultant workspaces | Implemented and tested | New in 4.0 |
| Homeowner project workspace | Partially implemented | Uses the company screens under a house name |
| Several roles under one identity | Not implemented | One mobile number has one role |
| Industry, quantity surveyor and PMC roles of their own | Not implemented | Use company, engineer or consultant |
| Equipment rental operator workspace | Partially implemented | A supplier can mark catalogue items for hire; no rental bookings |

## 6-8 Labour addas and daily availability

| Capability | Status | Note |
|---|---|---|
| Adda records with verified, reported and demonstration labels | Implemented and tested | Only the platform administrator can mark an adda verified |
| Available today, tomorrow, this week or from a date, with expiry | Implemented and tested |  |
| Search by adda, area, date and wage | Implemented and tested |  |
| "Available again" notice to employers | Partially implemented | Goes only to employers who shortlisted the worker |
| Adda map and coordinator workspace | Not implemented |  |

## 9-13 Profiles, search and relocation

| Capability | Status | Note |
|---|---|---|
| Worker profile with consent and visibility withdrawal | Implemented and tested |  |
| Phone, age and certificate verification | Blocked | Needs an SMS or verification provider |
| Job search filters, saved jobs and searches, alerts | Implemented and tested |  |
| Employer search without posting work, shortlist, compare, bulk and team offers | Implemented and tested |  |
| State, district, city and pincode locations | Partially implemented | Typed by the user; no full location directory, mandal level or geocoding |
| Outstation terms: accommodation, food, travel, return and grievance contact | Implemented and tested |  |
| Voice-assisted search | Partially implemented | Depends on the browser |

## 14-18 Mastri, consent, bookings and welfare

| Capability | Status | Note |
|---|---|---|
| Team invitations and individual confirmation by default | Implemented and tested |  |
| Delegated booking with skill, wage, area, duration and expiry limits | Implemented and tested |  |
| Separate consent for attendance and wage visibility | Implemented and tested |  |
| Offers, acceptance, cancellation, overlap and vacancy limits | Implemented and tested |  |
| Counter-offers and work extensions | Not implemented | Reject and send a new offer |
| Replacement workers | Partially implemented | Manual: cancel, then invite another |
| Grievance, answer and appeal | Implemented and tested | No independent grievance officer |
| Assisted registration for people without smartphones | Partially implemented | No IVR or call service |
| SMS | Simulated | Simulator only |
| Day-before reminder | Partially implemented | Created when the person opens notifications |
| Minimum wage check | Partially implemented | Against the figure the company enters; no jurisdiction rule library |

## 19-21 Attendance, wages and payments

| Capability | Status | Note |
|---|---|---|
| Present, half day, absent and overtime with approval | Implemented and tested |  |
| Check-in and check-out times, QR, leave and holidays | Not implemented |  |
| Piece-rate wages from measured output | Not implemented |  |
| UPI and bank preferences, masked | Partially implemented | Encrypted only when DATA_KEY is set |
| Payment instructions, batches, approval, record, acknowledgement and failure | Implemented and tested |  |
| Duplicate payment prevention and wage accounting entries | Implemented and tested |  |
| Payment evidence file attachment | Not implemented | Reference number only |
| Payout or payment gateway integration | Not implemented | No provider configuration screen either |

## 22-26 Tender, contracts, BOQ, schedule and documents

| Capability | Status | Note |
|---|---|---|
| Leads, tenders, margin, deposit and submission dates | Implemented and tested |  |
| Bid document analysis with cited passages | Implemented and tested | Text and CSV files; no PDF layout, drawing or OCR reading |
| Convert an awarded tender into a project | Not implemented | Create the project by hand |
| BOQ entry, templates, CSV import and export | Implemented and tested |  |
| Excel import, rate analysis, productivity factors and BOQ versions | Not implemented | Changes are in the audit log |
| Schedule with dependencies, progress, timeline and delay warnings | Implemented and tested |  |
| Critical path, float, baseline and earned value | Not implemented |  |
| Drawing register, revisions, approval, RFIs and submittals | Implemented and tested | Register only; drawing files are not uploaded |
| CAD, BIM, bar bending schedules and quantity take-off from drawings | Not implemented |  |

## 27-30 Site, quality, measurement, subcontractors

| Capability | Status | Note |
|---|---|---|
| Daily report, with voice | Implemented and tested |  |
| Site photos with client sharing | Implemented and tested | New in 4.0; 60 per project, not in the downloadable backup; no video |
| AI reading of photos | Not implemented |  |
| Quality, safety and heat registers | Implemented and tested | No concrete test or inspection plan templates |
| Measurement Book with evidence, checking and approval | Implemented and tested | Evidence is a written reference |
| Running bills limited to approved measurements; retention and advance recovery | Implemented and tested |  |
| Final bill and milestone bill workflow | Partially implemented |  |
| Subcontractor work orders and retention | Partially implemented | Their measurements and payments are not linked |
| Equipment hours, fuel and breakdowns | Partially implemented | No allocation or overlap control |

## 31-32 Portals, handover and maintenance

| Capability | Status | Note |
|---|---|---|
| Supplier catalogue, enquiry, quotation, order view and delivery note | Implemented and tested |  |
| Supplier invoices and receivables | Not implemented |  |
| Consultant drawings, queries and remarks | Implemented and tested | No inspection, measurement or approval rights |
| Client progress, reports, certified bills, changes and photos | Implemented and tested | No receipts, document files or signature |
| Handover checklist | Implemented and tested |  |
| Warranties, defect liability, maintenance requests and contracts | Implemented but untested | Registers added in 4.0; no reminders or lifecycle cost |

## 33-34 Procurement and stores

| Capability | Status | Note |
|---|---|---|
| Indent, quotations, levelling, vendor checks, order and delivery | Implemented and tested |  |
| Procurement plan: demand, stock, delivery risk and re-checks | Implemented and tested |  |
| Three-way invoice matching | Not implemented |  |
| Price history and vendor performance scores | Not implemented |  |
| Opening, receipt, issue, return, adjustment and forecast with two confirmations | Implemented and tested |  |
| Transfers between sites, reserved stock and valuation method choice | Not implemented |  |

## 35-37 Accounts, compliance and environment

| Capability | Status | Note |
|---|---|---|
| Entries from records, vouchers, ledgers, trial balance, profit, balance sheet and cash flow | Implemented and tested |  |
| Ageing, period lock and 7, 30, 60 and 90 day forecast | Implemented and tested |  |
| Project position: contract, budget, actual, committed, to complete and margin | Implemented and tested |  |
| Fixed asset register and depreciation schedule | Partially implemented | Categories and vouchers only |
| GST and TDS records, licences and expiry | Partially implemented | No statutory filing or reviewed rule versions |
| Environment readings | Implemented but untested | Measured quantities only; no carbon estimates |

## 38-41 Agents and MCP

| Capability | Status | Note |
|---|---|---|
| 25 agents proposing actions that people approve | Implemented and tested | Rule-based; a language model is used only with a Gemini key, not tested with a real key |
| Saved jobs, pause, resume and duplicate prevention | Implemented and tested |  |
| Cancel a running job | Not implemented |  |
| One-sentence workforce planning across addas and mastri teams | Partially implemented | Makes a job post and requests; does not run the full 17 steps from one sentence |
| MCP tools with sign-in and no approval tool | Implemented and tested | Tested with the official MCP SDK client, not with a third-party product such as Amber |

## 42-47 Technology

| Capability | Status | Note |
|---|---|---|
| PostgreSQL permanent storage | Integration-ready but not connected | Tested against a local PostgreSQL server; the host still needs a database address. One server instance only |
| Relational schema and migrations | Not implemented | Records are stored as documents |
| PIN hashing, sessions, roles, company isolation and audit log | Implemented and tested |  |
| PIN change, recovery code, owner reset and request limits | Implemented and tested | New in 4.0 |
| Platform administrator workspace | Not implemented | The administrator can only verify addas |
| Project-level permissions | Not implemented | Company roles apply to all projects |
| Account deletion and data retention rules | Not implemented |  |
| Offline entry and synchronisation | Not implemented |  |
| Company backup download, restore and automatic copies | Implemented and tested | Excludes payment details, addas and photos |
| Twelve languages | Partially implemented | Main wording only |
| Country packs and other currencies | Not implemented | India only |

## 48-53 Demonstration and release

| Capability | Status | Note |
|---|---|---|
| Fictional sample data and read-only sample explorer | Partially implemented | Does not include every stakeholder |
| End-to-end flows in automated tests | Partially implemented | Each stage is tested; there is no single tender-to-handover run |
| Procurement intelligence demonstration | Implemented and tested |  |
| Automatic walkthrough PDF from the running app | Implemented and tested |  |
