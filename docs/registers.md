# Module and agent registers (version 4.0)

## Divisions
| Division | About |
|---|---|
| Construction Operating System | Tendering, planning, site work, quality, safety and handover. |
| Employment and Workforce Exchange | Workers, mastris, teams and employers find each other. |
| Supply Chain, Procurement and Stores | Vendors, orders, materials, stock and work orders. |
| Accounts, Cost Management and Cash Flow | Income, expenses, budgets, cash flow, profit and statements. |

## Modules
The status here is the module's own label. For detail see requirements-matrix.md.

| No | Module | Group | Status |
|---|---|---|---|
| 1 | Organisation and roles | Plan | Working |
| 2 | Leads and clients | Tender | Working |
| 3 | Tender and estimation | Tender | Working |
| 4 | Projects | Plan | Working |
| 5 | BOQ and rate analysis | Tender | Working |
| 6 | Planning and schedule | Plan | Working |
| 7 | Drawings and documents | Plan | Working |
| 8 | Submittals and RFIs | Plan | Working |
| 9 | Workforce register | Build | Working |
| 10 | Attendance | Build | Working |
| 11 | Wages | Bill | Working |
| 12 | Labour exchange | Employ | Working |
| 13 | Subcontractors and work orders | Procure | Working |
| 14 | Procurement | Procure | Working |
| 15 | Vendors | Procure | Working |
| 16 | Inventory and stores | Procure | Working |
| 17 | Equipment and fuel | Build | Working |
| 18 | Daily progress report | Build | Working |
| 19 | Quality and snags | Build | Working |
| 20 | Safety and heat | Build | Working |
| 21 | Measurement and RA billing | Bill | Working |
| 22 | Change orders and claims | Bill | Working |
| 23 | Client view and handover | Handover | Preview |
| 24 | Accounting ledger | Bill | Working |
| 25 | Budget and cash flow | Bill | Working |
| 26 | Tax exports | Bill | Preview |
| 27 | Compliance register | Handover | Working |
| 28 | Financial statements and profitability | Bill | Working |
| 29 | Reports | Handover | Working |
| 30 | Admin and audit | Handover | Working |

## Agents
Agents are fixed rules over recorded data. They propose; a person approves.

| No | Agent | Team | Status |
|---|---|---|---|
| 1 | Managing agent | Managing | Working |
| 2 | BOQ checker | Engineering | Working |
| 3 | Estimation | Engineering | Working |
| 4 | Schedule risk | Engineering | Working |
| 5 | Documents and drawings | Engineering | Working |
| 6 | Submittal and RFI | Engineering | Working |
| 7 | Attendance checker | Operations | Working |
| 8 | Wage checker | Finance | Working |
| 9 | Labour matching | Operations | Working |
| 10 | Voice and language helper | Operations | Preview |
| 11 | Procurement planner | Operations | Working |
| 12 | Bid levelling | Operations | Working |
| 13 | Vendor pre-qualification | Operations | Working |
| 14 | Delivery and stock | Operations | Working |
| 15 | Equipment | Operations | Working |
| 16 | Daily report | Operations | Working |
| 17 | Quality | Engineering | Working |
| 18 | Safety | Operations | Working |
| 19 | Billing | Finance | Working |
| 20 | Cost and cash flow | Finance | Working |
| 21 | Compliance | Audit | Working |
| 22 | Independent auditor | Audit | Working |
| 23 | Labour demand planner | Operations | Working |
| 24 | Booking follow-up | Operations | Working |
| 25 | Fair work | Audit | Working |

## Record registers
| Register | Who may add | States |
|---|---|---|
| Leads and clients | owner, manager, engineer | new → quoted → won → lost |
| Tender and estimation | owner, manager, engineer | draft → submitted → won → lost |
| Planning and schedule | owner, manager, engineer | planned → ongoing → done |
| Drawings and documents | owner, manager, engineer | received → approved → superseded |
| Submittals and RFIs | owner, manager, engineer, supervisor | open → answered → closed |
| Subcontractors and work orders | owner, manager, engineer | draft → approved → completed |
| Quotations | owner, manager, engineer, storekeeper, accountant | received → withdrawn |
| Purchase orders | owner, manager, engineer, accountant | draft → issued → delivered → cancelled |
| Equipment and fuel | owner, manager, engineer, supervisor | logged → checked |
| Quality and snags | owner, manager, engineer, supervisor | open → fixed → verified |
| Safety and heat | owner, manager, engineer, supervisor | open → closed |
| Change orders and claims | owner, manager, engineer | proposed → approved → rejected |
| Expected receipts and payments | owner, accountant | expected → settled |
| Client handover | owner, manager, engineer | pending → ready → accepted |
| Warranties and defect liability | owner, manager, engineer | active → closed |
| Maintenance and service | owner, manager, engineer, supervisor | open → done → closed |
| Environment records | owner, manager, engineer, supervisor | recorded → checked |
| Compliance register | owner, manager, accountant | valid → closed |

## Roles
owner, manager, engineer, supervisor, storekeeper, accountant, auditor, worker, mastri, hirer, supplier, client, consultant
