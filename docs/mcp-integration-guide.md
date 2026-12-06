# ConCOS MCP Integration Guide for Kaya's technical team

Version 4.3 · 6 December 2026 · A RaMYOS Initiative · Kaya AI Grand Challenge, Round 1, Track 03

> **ConCOS is designed for Amber interoperability through MCP. External MCP client testing is documented separately. Direct Amber integration has not yet been performed.**
>
> Everything below was tested with the official MCP TypeScript SDK client and the official MCP Inspector. No Amber interface was built or simulated, and no connection to Amber is claimed.

## 1. Endpoint

| | |
|---|---|
| Path | `POST /mcp` on the ConCOS server |
| Full URL | `https://<host where ConCOS is deployed>/mcp` |
| Ask the server | `GET /api/mcp-info` returns the exact endpoint for the host you reach, with no secret and no data |
| Where it was tested | A local server started by `scripts/mcp-verify.ts` (`http://127.0.0.1:<port>/mcp`). Amber can only reach a deployed, publicly reachable HTTPS URL. Deployment is the team's step, and this guide does not claim one |

## 2. Transport

MCP **Streamable HTTP**, stateless: each call is a JSON-RPC message sent by `POST`. There is no session id to keep, and no server-sent-event stream is needed. `GET /mcp` answers 405 by design. Server name `ramyos-buildcose`, version 4.3.0.

## 3. Authentication

Send `Authorization: Bearer <sign-in token>` on every request. A request without a valid token is refused with HTTP 401 before any MCP message is read.

1. Get a token: `POST /api/auth/login` with `{"phone": "...", "pin": "..."}`. Tokens last 12 hours.
2. Use a **dedicated account for Amber**, created by the company owner under Team with the role `engineer` or `manager`. Procurement tools need owner, manager or engineer; a worker or client account is refused (tested).
3. The token belongs to one company. Amber sees only that company's projects. Another company's data is refused (tested).
4. Do not paste the token into chats or repositories. Rotate by signing in again.

## 4. Independently callable specialist tools

Each tool reads only the documents sent in the call (`docs`) or a built-in fictional sample, stores nothing, and **orders or approves nothing**. There is no approval, payment or ordering tool on the server (tested).

| Tool | Specialist | Input | What it returns |
|---|---|---|---|
| `analyse_bid_package` | all four document specialists, then verification | `sample` or `docs`, `goal`, `orderBy`, `requiredOnSite`, `useModel` | ranking and a decision with reasons; no order |
| `level_bids` | bid levelling | as above, or `bids[]` entered by hand | like-for-like prices; an unpriced exclusion makes the bid incomplete, never guessed |
| `check_specification_compliance` | technical compliance | as above | line-by-line comparison with units converted; a low price never overrides a deviation |
| `prequalify_vendor` | vendor pre-qualification | as above | pass, flag or fail with the register row used |
| `assess_delivery_risk` | delivery risk | as above | float in weeks against the required-on-site date; no probabilities |
| `verify_procurement_findings` | independent verification | as above, plus optional `citations[]` made by another agent | re-opens every citation, recomputes prices, lists conflicts. **Amber can send its own citations to be checked** |
| `calculate_material_requirements` | material planning | `projectId`, `horizonDays` 7, 14 or 30 | need, usable stock, safety stock, net required, order-by date, formula, sources, what is missing |
| `generate_procurement_plan` | project plan | `projectId` | material need, stock, quotations, vendor checks, delivery risk; read only |

Other tools on the same server (12 more): `list_agents`, `list_projects`, `project_summary`, `boq_lines`, `project_costs`, `workforce_search`, `start_job`, `run_agent`, `get_job`, `list_jobs`, `resume_job`, `procurement_plan`. 20 tools in total.

## 5. Input and output schemas

- **Input**: every tool publishes its JSON Schema through `tools/list` (`inputSchema`). The full list is in `docs/mcp-verification/verification-run.json`. Bad input, such as `horizonDays: 5`, is rejected, not guessed.
- **Output**: the eight specialist tools return one envelope, `buildcose.specialist-result/1.0` (JSON Schema draft-07). It is served three ways: as the MCP resource `buildcose://schemas/specialist-result/1.0` (`resources/read`), as the file `schemas/specialist-result.schema.json`, and checked by the server before every reply. The verification run re-validates every result with a separate validator on the client side.

Envelope fields: `schema, tool, agentId, jobId, projectId, packageId, inputs[{name, sha}], findings[{vendor, code, severity, text, evidence[{doc, line, quote}]}], calculated, units, evidence{citationsChecked, citationsFailed}, confidence, confidenceMethod, confidenceNote, missingInformation, warnings, recommendedActions, humanReviewRequired, execution{status, serverMs, modelResponseMs, model, inputTokens, outputTokens, estimatedCostUsd}, approval`.

## 6. Actual MCP client connection test

Run on 6 December 2026 with `node --import tsx scripts/mcp-verify.ts --inspector`:

- Client 1: **official `@modelcontextprotocol/client`** (TypeScript SDK) over real HTTP to the running server.
- Client 2: **official MCP Inspector**, CLI mode (`npx @modelcontextprotocol/inspector --cli <url> --transport http --header "Authorization: Bearer <token>" --method tools/list`).
- Result: **32 checks passed, 0 failed.** The report is `docs/mcp-verification/verification-report.md`. Re-running it on any machine repeats the test.

## 7. Tool discovery and invocation results

- Discovery: 20 tools listed, all eight specialists present, every tool with an input schema, none that approves, pays or orders. One schema resource listed and read; it matches the file byte for byte.
- Invocation: each specialist was called with a built-in fictional package. All results validated against the schema. Citations checked: 111 (analyse), 26 (level), 52 (compliance), 6 (pre-qualify), 27 (delivery), with 0 failed. Calls took 5 to 21 ms with the rule-based path (no model, no cost).
- Refusals tested: no token (refused), a worker account (refused), invalid `horizonDays` (refused), a made-up citation (caught by `verify_procurement_findings`).
- Every call and full result: `docs/mcp-verification/tool-call-transcript.json`. Inspector output: `docs/mcp-verification/inspector-*.json`.

## 8. What a structured response looks like

Excerpt from `assess_delivery_risk` on the fictional alpha-switchgear package (shortened):

```json
{
  "schema": "buildcose.specialist-result/1.0",
  "tool": "assess_delivery_risk",
  "agentId": "delivery_risk",
  "findings": [{
    "vendor": "Demo Power Systems A", "code": "late", "severity": "block",
    "text": "Latest arrival 2027-06-27 is 16.9 weeks after the required date 2027-03-01.",
    "evidence": [{ "doc": "bid-a.md", "line": 6, "quote": "Delivery: 18-22 weeks" }]
  }],
  "evidence": { "citationsChecked": 27, "citationsFailed": 0 },
  "confidence": 0.85,
  "confidenceMethod": "Starts at 0.90 and loses points for each unreadable price, missing date, conflicting source or failed citation...",
  "humanReviewRequired": true,
  "execution": { "status": "completed", "model": "none (rule-based)", "estimatedCostUsd": 0 },
  "approval": "..."
}
```

- **Sources**: every finding carries document, line and the quoted text; `verify_procurement_findings` re-opens them.
- **Confidence**: 0 to 1, a heuristic score from the factors named in `confidenceMethod`. It is **not a calibrated probability**. A package with unresolved conflicts can score 0 (the fictional sample is built with traps for this).
- **Human review**: `humanReviewRequired` is true whenever a point is open, missing, conflicting or blocked. A person approves in the ConCOS web app; no agent can.

## 9. How Kaya's team connects Amber to ConCOS

1. **We provide**: the deployed HTTPS URL of ConCOS, a dedicated `engineer` account (phone + PIN) and a short-lived token. Send us the sign-in method Amber's MCP client supports if it cannot send a custom `Authorization` header (see "Not yet known").
2. **In Amber's MCP client configuration**, add a remote server of type *Streamable HTTP* with URL `https://<host>/mcp` and header `Authorization: Bearer <token>`.
3. **Check discovery**: Amber should list 20 tools. Read `buildcose://schemas/specialist-result/1.0` once to learn the output shape.
4. **Smoke test**: call `assess_delivery_risk` with `{"sample": "alpha-switchgear"}`. Expect `schema: "buildcose.specialist-result/1.0"`, `citationsFailed: 0`.
5. **Real use**: send documents as `docs: [{name, text}]` named `bid-*.md`, `spec.md`, `datasheet-*.md`, `vendors.csv`, `scope.csv`, `project.md`, `policy.md`. Show `findings`, `confidence` and `humanReviewRequired` to the person; do not act on a result with `humanReviewRequired: true` without them.
6. **Cross-check**: pass Amber's own citations to `verify_procurement_findings` to have them re-opened against the documents.

Minimal TypeScript client (same as the verification script):

```ts
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
const client = new Client({ name: 'amber-test', version: '1.0.0' });
await client.connect(new StreamableHTTPClientTransport(new URL('https://<host>/mcp'),
  { requestInit: { headers: { Authorization: 'Bearer <token>' } } }));
const out = await client.callTool({ name: 'assess_delivery_risk', arguments: { sample: 'alpha-switchgear' } });
console.log(out.structuredContent.humanReviewRequired);
```

## 10. Limits and honest status

- **Amber has not connected.** Direct Amber integration has not yet been performed. We do not know Amber's MCP client capabilities.
- **Not yet known**: whether Amber can send a bearer header (the token comes from a sign-in, not an OAuth flow), and where Amber will run (the deployed URL must be reachable from it). Ask Kaya's team.
- The verification used a local server and fictional data. The deployed demo has not been load-tested or independently security-reviewed. This is a prototype, not a production service.
- Material requirements use building-area planning norms, not a drawing take-off. Reserved stock is 0 (no reservation records exist) and supplier deliveries cannot be counted (purchase orders carry no material or quantity); both are listed in `missingInformation`.
- The model-assisted path (`useModel: true`) needs a Gemini key on the server and has not yet been measured on the deployed app.
- Payments: no agent releases wages, places binding orders or approves its own actions; the server has no such tool.

*The product was renamed from BuildCOSE to ConCOS in version 4.3. Technical identifiers (`buildcose.specialist-result/1.0`, `buildcose://schemas/...`, server name `ramyos-buildcose`) keep the earlier form so connections do not break.*

*Files: docs/mcp.md (reference), schemas/specialist-result.schema.json, scripts/mcp-verify.ts, docs/mcp-verification/.*
