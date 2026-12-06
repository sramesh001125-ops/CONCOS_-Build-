# MCP (version 4.2)

Verification and Amber guide: [integration guide](mcp-integration-guide.md), [verification report](mcp-verification/verification-report.md). Run `node --import tsx scripts/mcp-verify.ts --inspector` to repeat. `GET /api/mcp-info` returns the endpoint and sign-in needs; the result schema is also the MCP resource `buildcose://schemas/specialist-result/1.0`.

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

Schema: [schemas/specialist-result.schema.json](../schemas/specialist-result.schema.json) (JSON Schema draft-07). The server validates every result against it before returning; tests/mcp.test.ts validates all tools with an independent validator.

Material requirements: per material it returns total estimated need, planned use in the 7, 14 or 30 day horizon, usable stock, safety stock (the minimum level set in Stores; 0 and flagged if none), approved indents not yet received (shown but NOT counted as confirmed incoming), net required, supplier lead days, recommended order-by date, formula and sources. Known gaps: no reservation records exist (reserved is 0), purchase orders carry no material or quantity so confirmed supplier deliveries cannot be counted, and there is no drawing take-off (building-area norms, flagged in missingInformation).

Model measurement: `POST /api/procure/measure` (owner; button on Bid documents) runs the sample package 3 times rule-based and, if `GEMINI_API_KEY` is set, 3 times model-assisted, reporting end-to-end time, model response time, tokens and estimated cost. Without a key the model part reports `blocked`. The per-million-token prices are configurable defaults (`GEMINI_PRICE_IN`, `GEMINI_PRICE_OUT`), not a verified price list.

Tested with the official client library (tests/mcp.test.ts) and the official MCP Inspector (scripts/mcp-verify.ts): discovery of all eight, each call validated against the schema, a fake citation caught, bad inputs and a worker account refused, no token refused, changed documents give a different ranking. BuildCOSE is designed for Amber interoperability through MCP. External MCP client testing is documented separately. Direct Amber integration has not yet been performed.
