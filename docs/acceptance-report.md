# Acceptance test report (version 4.0)

Run on 2026-12-06 with invented records. **Result of 47 tests: 45 pass, 2 fail, 0 blocked.**
The phone-verification, SMS and payment-provider integrations are not connected and none of them is marked as passed. Test 2 passes only in that the app correctly shows a phone as NOT verified. Database, layout and PDF results are taken from separate runs and passed in to this script. Repeat with: npx tsx scripts/acceptance-report.ts

| No | Test | Input | Expected | Observed | Evidence | Status |
|---|---|---|---|---|---|---|
| 1 | Independent registration and role permissions | A worker signs up and asks for company accounts | ["worker",403] | ["worker",403] | server answer in this run | Pass |
| 2 | Phone verification status | Read the new worker profile | false | false | server answer in this run | Pass |
| 3 | Tenant isolation | Another company asks for this project’s BOQ and measurements | [404,404] | [404,404] | server answer in this run | Pass |
| 4 | Digital Labour Adda registration | A company lists a new adda | "user-reported" | "user-reported" | server answer in this run | Pass |
| 5 | Same-day worker availability | Worker declares "available today"; company searches today | true | true | server answer in this run | Pass |
| 6 | Expiry of stale availability | The statement’s expiry time is set in the past | false | false | expiry time changed directly in the test database | Pass |
| 7 | Job search | Worker searches mason jobs paying at least 850 | ["Plaster work"] | ["Plaster work"] | server answer in this run | Pass |
| 8 | Employer search without posting work | A company with no job searches masons | true | true | server answer in this run | Pass |
| 9 | Future and relocation searches | Search workers willing to relocate for next week | ["Sunil"] | ["Sunil"] | server answer in this run | Pass |
| 10 | Mastri team creation | Mastri invites a worker | ["invited"] | ["invited"] | server answer in this run | Pass |
| 11 | Worker consent | The worker accepts membership without delegating | ["active"] | ["active"] | server answer in this run | Pass |
| 12 | Delegated booking authority | Worker allows booking at 800 or more; mastri applies for him at 900, then at 700 | [200,403] | [200,403] | server answer in this run | Pass |
| 13 | Revoked and expired authority | Worker withdraws permission; later grants one that ended yesterday; mastri applies each time | [403,403] | [403,403] | server answer in this run | Pass |
| 14 | Unauthorised attendance and wage access | Mastri without separate consent opens member earnings | ["Mastri"] | ["Mastri"] | server answer in this run | Pass |
| 15 | Bulk recruitment | Invite two workers to one job with two places | [200,200] | [200,200] | server answer in this run | Pass |
| 16 | Overlapping booking prevention | A second company books the same worker for the same day | 409 | 409 | server answer in this run | Pass |
| 17 | Project allocation | Accept a booking linked to a project | true | true | server answer in this run | Pass |
| 18 | Attendance and overtime | Present with 2 overtime hours | ["present",2] | ["present",2] | server answer in this run | Pass |
| 19 | Wage calculation | Rate 800, present, 2 overtime hours, approved | 1200 | 1200 | server answer in this run | Pass |
| 20 | UPI and bank payment instructions | Worker saves a UPI ID; company asks for an instruction | [1200,true] | [1200,true] | server answer in this run | Pass |
| 21 | External payment recording | Record 700 paid by UPI with a reference | ["recorded",500] | ["recorded",500] | server answer in this run | Pass |
| 22 | Worker acknowledgement | Worker confirms receipt | "acknowledged" | "acknowledged" | server answer in this run | Pass |
| 23 | Duplicate payment prevention | The same reference is recorded again | 409 | 409 | server answer in this run | Pass |
| 24 | Accurate accounting entries | Wages 1200 approved, 700 paid | [1200,500] | [1200,500] | server answer in this run | Pass |
| 25 | Supplier registration | Supplier registers and saves business details | "Acceptance Traders" | "Acceptance Traders" | server answer in this run | Pass |
| 26 | Procurement approval | A draft order is made from the plan, then issued by a person | ["draft",200] | ["draft",200] | server answer in this run | Pass |
| 27 | Goods receipt | Receipt of 20 bags on top of 100, confirmed by both persons | 120 | 120 | server answer in this run | Pass |
| 28 | Inventory reconciliation | Issue 40 bags; then try to issue 100 more | [80,400] | [80,400] | server answer in this run | Pass |
| 29 | Measurement Book | Supervisor records 8 cum and tries to check it himself; owner checks and approves | [403,"approved"] | [403,"approved"] | server answer in this run | Pass |
| 30 | Running bill certification | Certify 40000 (measured value 40000), then try to certify 100000 | [200,409] | [200,409] | server answer in this run | Pass |
| 31 | Balanced journals | Compare total debits and credits | true | true | server answer in this run | Pass |
| 32 | Trial balance | Open the trial balance | true | true | server answer in this run | Pass |
| 33 | Profit and loss | Income less expense equals profit | true | true | server answer in this run | Pass |
| 34 | Balance sheet reconciliation | Assets equal liabilities and equity | true | true | server answer in this run | Pass |
| 35 | Cash flow | 700 of wages paid by UPI | -700 | -700 | server answer in this run | Pass |
| 36 | Agent execution | Ask the managing agent for a morning check | true | true | server answer in this run | Pass |
| 37 | Audit detection | Independent auditor is part of the job | true | true | server answer in this run | Pass |
| 38 | Human approvals | Agents propose material actions on practice data; the site supervisor of another company, then a person with no sign-in, try to approve; the owner approves | [true,404,401,200] | [true,404,401,200] | server answer in this run | Pass |
| 39 | Persistent agent jobs | Restart the server and read the job | true | true | server stopped and started on the same file | Pass |
| 40 | Database survival after rebuild | tests/persistence.test.ts with a PostgreSQL address: a replacement server reads the records | records present | persistence test passed (1 of 1) against PostgreSQL 16 on this machine | local PostgreSQL 16; no hosted database is connected | Pass |
| 41 | Offline synchronisation | Enter attendance without a connection | queued and synchronised | offline entry is not built | docs/requirements-matrix.md | Fail |
| 42 | Backup restoration | Download the company copy, delete the project record, restore the copy | [false,true] | [false,true] | record deleted directly in the test database | Pass |
| 43 | Credential recovery | Create a recovery code, then set a new PIN with it | [200,200] | [200,200] | server answer in this run | Pass |
| 44 | Multilingual coverage | Compare fixed wording with the 12 bundled languages | all wording translated | 308 of 2824 strings translated | docs/untranslated-strings.txt | Fail |
| 45 | Responsive layouts | Automated browser run at 320, 360, 390, 430, 768, 1280 and 1920 pixels | no overflow, clipped buttons or page errors | no overflow, clipped headings or page errors on the screens visited | headless Chromium; no physical phone | Pass |
| 46 | MCP interoperability | The official MCP SDK client lists tools and reads project costs | true | true | SDK client, not a third-party product | Pass |
| 47 | Complete PDF generation | The app’s "Make a fresh PDF" button | full screens, none blank | 91 screens captured, none blank, 130 pages | public/walkthrough/ | Pass |
