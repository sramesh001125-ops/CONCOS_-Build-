# Employment and Workforce Exchange: functional test report

Version 4.0. Run on 2026-12-06 (India time) with `EXCHANGE_REPORT=1 npm test`, against the real server and a database file, with invented people.
The "observed" column is what the server answered in that run.

**Result: 64 of 64 checks passed.**

| Spec test | Check | Expected | Observed | Result |
|---|---|---|---|---|
| 1 | Workers registered in separate accounts can each sign in | [200,200,200] | [200,200,200] | Pass |
| 1 | Profile has a worker ID, and the phone is not claimed as verified | [true,false] | [true,false] | Pass |
| 2 | An invited worker is not a team member before agreeing | ["invited"] | ["invited"] | Pass |
| 2 | The mastri cannot apply for a worker who has not consented | 403 | 403 | Pass |
| 2 | After the worker accepts, membership is active | ["active"] | ["active"] | Pass |
| 2 | Assisted registration records a team of two | 2 | 2 | Pass |
| 3 | Two independent companies each see only their own project | [["North Builders site"],["South Constructions site"]] | [["North Builders site"],["South Constructions site"]] | Pass |
| 4 | A company finds consenting workers registered outside it | ["Asha Mason","Eshwar Mason","Mahesh Mastri"] | ["Asha Mason","Eshwar Mason","Mahesh Mastri"] | Pass |
| 4 | A worker who withdrew search consent is not listed | false | false | Pass |
| 4 | Filter by two skills | ["Asha Mason"] | ["Asha Mason"] | Pass |
| 4 | Filter by distance (5 km of Kukatpally, electrician) | ["Bala Electrician"] | ["Bala Electrician"] | Pass |
| 4 | Filter by experience, highest wage and certificate | [["Bala Electrician"],[],["Bala Electrician"]] | [["Bala Electrician"],[],["Bala Electrician"]] | Pass |
| 4 | Filter for mastri-led teams of at least three | ["Mahesh Mastri"] | ["Mahesh Mastri"] | Pass |
| 11 | Search results carry no phone number, PIN or consent record | [false,false,false] | [false,false,false] | Pass |
| 5 | Jobs by skill | ["Local plaster","Low paid brickwork"] | ["Local plaster","Low paid brickwork"] | Pass |
| 5 | Jobs by distance from the worker's area (10 km) | ["Local plaster"] | ["Local plaster"] | Pass |
| 5 | Jobs by minimum wage | ["Local plaster","Warangal roof"] | ["Local plaster","Warangal roof"] | Pass |
| 5 | Jobs by type, accommodation and outstation | ["Warangal roof"] | ["Warangal roof"] | Pass |
| 5 | Jobs by commencement date (availability) | ["Low paid brickwork","Warangal roof"] | ["Low paid brickwork","Warangal roof"] | Pass |
| 5 | A weekly wage is shown as stated, with a day figure for comparison | [5400,"week",900] | [5400,"week",900] | Pass |
| 6 | A company with no posted job can shortlist a worker | [0,1] | [0,1] | Pass |
| 7 | An offer carries written terms and waits for the worker | ["requested",900,null] | ["requested",900,null] | Pass |
| 7 | The employer cannot accept its own invitation | 403 | 403 | Pass |
| 7 | The worker accepts; both acceptances are recorded | ["confirmed",true,true] | ["confirmed",true,true] | Pass |
| 7 | Phone numbers are shared only after confirmation | "9812300001" | "9812300001" | Pass |
| 12 | The worker was notified of the invitation, the employer of the acceptance | [true,true] | [true,true] | Pass |
| 12 | A matching new job raises an alert | true | true | Pass |
| 12 | The employer who shortlisted hears the worker is available again | true | true | Pass |
| 12 | After opt-out, a new job does not appear in notifications | false | false | Pass |
| 12 | SMS records are marked as simulated | true | true | Pass |
| 8 | One offer invites the mastri and both members | 3 | 3 | Pass |
| 8 | The whole team is confirmed after each acceptance | 3 | 3 | Pass |
| 9 | An overlapping booking is refused | [409,"Worker is already booked on these dates"] | [409,"Worker is already booked on these dates"] | Pass |
| 9 | A booking on dates the worker blocked is refused | 409 | 409 | Pass |
| 9 | Bulk invitation reaches three workers for two places | 3 | 3 | Pass |
| 9 | Only two can be confirmed | [200,200,409] | [200,200,409] | Pass |
| 8 | A mastri cannot quote for someone outside the team | 403 | 403 | Pass |
| 8 | An accepted quotation confirms only the member who delegated; the other must confirm | ["confirmed","requested",880,880] | ["confirmed","requested",880,880] | Pass |
| 8 | The member without delegation confirms his own place | "confirmed" | "confirmed" | Pass |
| 8 | A mastri cannot apply below the wage a worker set | 403 | 403 | Pass |
| 10 | Recruitment dashboard counts the application and shortage | [1,1] | [1,1] | Pass |
| 10 | The worker joins the project workforce register | [true,["c27e49e0-274f-428a-876d-ed689bc1fd8d"]] | [true,["c27e49e0-274f-428a-876d-ed689bc1fd8d"]] | Pass |
| 11 | Another company does not see this private register | 0 | 0 | Pass |
| 10 | Attendance is calculated at the agreed wage | 800 | 800 | Pass |
| 10 | Worker earnings as [outstanding, paid] before any payment record | [800,0] | [800,0] | Pass |
| 10 | No payment is recorded until the employer records one | null | null | Pass |
| 10 | Worker earnings as [paid, outstanding] after a manual payment record | [800,0] | [800,0] | Pass |
| 11 | A company cannot see another company's bookings | false | false | Pass |
| 11 | A company cannot act on another company's booking | 404 | 404 | Pass |
| 11 | A company cannot match workers against another company's requirement | 404 | 404 | Pass |
| 11 | A worker cannot open the workforce directory | 403 | 403 | Pass |
| 11 | Without signing in, nothing is returned | 401 | 401 | Pass |
| 11 | Job listings do not carry the employer's organisation or project ids | false | false | Pass |
| 13 | After a server restart the same sign-in sees the same records | {"bookings":5,"workers":6,"saved":1} | {"bookings":5,"workers":6,"saved":1} | Pass |
| 14 | The company backup holds its requirements, bookings and shortlist, without start codes | [true,true,true,false] | [true,true,true,false] | Pass |
| 14 | Restore brings back the deleted booking and overwrites nothing | [1,true] | [1,true] | Pass |
| 14 | A lost database file is recovered from the newest server copy | [true,true,{"bookings":5,"workers":6,"saved":1}] | [true,true,{"bookings":5,"workers":6,"saved":1}] | Pass |
| 16 | A newly listed adda is user-reported, never verified | "user-reported" | "user-reported" | Pass |
| 16 | A company that is not the platform administrator cannot verify it | 403 | 403 | Pass |
| 17 | Before declaring, the worker is not in "available tomorrow" | false | false | Pass |
| 17 | Declaring tomorrow records the date and an expiry | ["2026-12-07",true] | ["2026-12-07",true] | Pass |
| 17 | The employer finds her for tomorrow at that adda | ["Asha Mason"] | ["Asha Mason"] | Pass |
| 17 | An expired statement no longer counts | [] | [] | Pass |
| 18 | Without separate consent the mastri sees no member earnings | ["Mahesh Mastri"] | ["Mahesh Mastri"] | Pass |

## Not covered by this automated run

- Test 15 (complete, non-blank PDF walkthrough) needs a browser. It is made by the app's "Make a fresh PDF" button; the result of the last run is in docs/walkthrough-check.md.
- Nothing was tested on a physical phone or inside Google AI Studio.
- No real SMS, phone verification or payment settlement exists to test.
