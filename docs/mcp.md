# MCP (version 4.0)

Endpoint: `POST /mcp` (Streamable HTTP, stateless). Header: `Authorization: Bearer <sign-in token>` from `POST /api/auth/login`. Tokens last 12 hours.

| Tool | Input | Who | Effect |
|---|---|---|---|
| list_agents | none | any | read |
| list_projects | none | company staff | read |
| project_summary | projectId | company staff | read |
| boq_lines | projectId | company staff | read |
| project_costs | projectId | owner, manager, accountant, auditor | read |
| procurement_plan | projectId | owner, manager, engineer | read |
| level_bids | bids[] | any | calculation only |
| workforce_search | skills, city, on, maxWage | employers | read; consenting workers only |
| start_job, run_agent, resume_job | goal, agentId, projectId, jobId | as in the app | records a job with proposals |
| get_job, list_jobs | jobId | as in the app | read |

Material demand, inventory, delivery risk, labour demand and audit findings are returned by `procurement_plan` and by running the matching agent.

Errors come back as `isError: true` with `{ error, needsHuman: true }`. There is **no approval tool**: a person approves in the web app.

Tested with the official `@modelcontextprotocol/client` library (tests/mcp.test.ts). **Not tested with Amber or any other third-party agent product.**
