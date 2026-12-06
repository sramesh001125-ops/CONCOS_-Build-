# MCP (version 4.1)

Endpoint: `POST /mcp` (Streamable HTTP, stateless). Header: `Authorization: Bearer <sign-in token>` from `POST /api/auth/login`. Tokens last 12 hours.

| Tool | Input | Who | Effect |
|---|---|---|---|
| list_agents | none | any | read |
| list_projects | none | company staff | read |
| project_summary | projectId | company staff | read |
| boq_lines | projectId | company staff | read |
| project_costs | projectId | owner, manager, accountant, auditor | read |
| procurement_plan, generate_procurement_plan | projectId | owner, manager, engineer | read (same function, two names) |
| workforce_search | skills, city, on, maxWage | employers | read; consenting workers only |
| start_job, run_agent, resume_job | goal, agentId, projectId, jobId | as in the app | records a job with proposals |
| get_job, list_jobs | jobId | as in the app | read |

Material demand, inventory, delivery risk, labour demand and audit findings are returned by `procurement_plan` and by running the matching agent.

Errors come back as `isError: true` with `{ error, needsHuman: true }`. There is **no approval tool**: a person approves in the web app.

## Procurement specialists (new in 4.1)
Each can be called alone by an authorised agent. Roles: owner, manager, engineer. They read only the documents you send (`docs`) or a built-in fictional `sample` (`alpha-switchgear`, `beta-chiller`), store nothing, and cannot reach another company's records.

| Tool | Specialist | Notes |
|---|---|---|
| analyse_bid_package | all four, then verification | ranking and decision, no order |
| level_bids | bid levelling | `bids[]` by hand, or documents; an unpriced exclusion makes it incomplete, never guessed |
| check_specification_compliance | technical compliance | numeric and unit comparison; price never overrides a deviation |
| prequalify_vendor | vendor pre-qualification | pass / flag / fail with the register row |
| assess_delivery_risk | delivery risk | float in weeks; no probabilities |
| verify_procurement_findings | independent verification | re-opens citations (also ones you supply), recomputes prices, finds conflicts |
| calculate_material_requirements | material planning | `projectId`, `horizonDays` 7, 14 or 30 |
| generate_procurement_plan | project plan | read only |

Options: `goal` (plain words), `orderBy`, `requiredOnSite`, `useModel` (default false: rule-based, no cost; true needs `GEMINI_API_KEY`).

Every result has the same envelope, `schema: "buildcose.specialist-result/1.0"`: agentId, jobId, projectId, packageId, inputs (name and hash), findings, calculated, units, evidence (citations checked and failed), confidence with its method (heuristic, not a calibrated probability), missingInformation, warnings, recommendedActions, humanReviewRequired, execution (status, serverMs, model, tokens, estimated cost).

Known gaps: `calculate_material_requirements` uses building-area norms and recorded issues, treats reserved stock, confirmed incoming deliveries and safety stock as unrecorded (listed in missingInformation), and has no drawing take-off. Output is checked in code for the required fields, not against a published JSON Schema file. Model response time is reported as null for rule-based runs.

Tested with the official client library (tests/mcp.test.ts): discovery of all eight, each call, a fake citation caught, bad inputs and a worker account refused, no token refused, changed documents give a different ranking. **Amber was not connected.**

Earlier tests with the official `@modelcontextprotocol/client` library (tests/mcp.test.ts). **Not tested with Amber or any other third-party agent product.**
