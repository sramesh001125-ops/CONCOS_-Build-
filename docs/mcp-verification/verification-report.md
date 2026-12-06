# BuildCOSE MCP verification (version 4.2)

Run: 2026-12-06T14:24:25.527Z
Client: @modelcontextprotocol/client 2.4.0 (official MCP TypeScript SDK)
Also: official MCP Inspector, CLI mode
Server: {"name":"ramyos-buildcose","version":"4.2.0"} at `http://127.0.0.1:34317/mcp` (a local server started by this script, port changes each run)

**32 checks passed, 0 failed.** Amber was not used. BuildCOSE is designed for Amber interoperability through MCP. External MCP client testing is documented separately. Direct Amber integration has not yet been performed.

| Result | Check | Detail |
|---|---|---|
| PASS | Initialize handshake over Streamable HTTP | {"name":"ramyos-buildcose","version":"4.2.0"} |
| PASS | No token is refused |  |
| PASS | A worker account cannot call a procurement tool |  |
| PASS | All eight specialist tools are listed | 20 tools in total |
| PASS | Every tool publishes an input schema |  |
| PASS | No tool approves, pays or orders |  |
| PASS | Output schema is served as an MCP resource and matches the file |  |
| PASS | analyse_bid_package {"sample":"alpha-switchgear","goal":"Get the switchgear pack: returns a result that validates against the published schema | 18 ms, confidence 0, humanReviewRequired true |
| PASS | analyse_bid_package {"sample":"alpha-switchgear","goal":"Get the switchgear pack: sources opened and none failed | 111 citations checked |
| PASS | level_bids {"sample":"alpha-switchgear","goal":"Get the switchgear pack: returns a result that validates against the published schema | 19 ms, confidence 0.7, humanReviewRequired true |
| PASS | level_bids {"sample":"alpha-switchgear","goal":"Get the switchgear pack: sources opened and none failed | 26 citations checked |
| PASS | check_specification_compliance {"sample":"alpha-switchgear","goal":"Get the switchgear pack: returns a result that validates against the published schema | 7 ms, confidence 0.87, humanReviewRequired true |
| PASS | check_specification_compliance {"sample":"alpha-switchgear","goal":"Get the switchgear pack: sources opened and none failed | 52 citations checked |
| PASS | prequalify_vendor {"sample":"alpha-switchgear","goal":"Get the switchgear pack: returns a result that validates against the published schema | 6 ms, confidence 0.95, humanReviewRequired false |
| PASS | prequalify_vendor {"sample":"alpha-switchgear","goal":"Get the switchgear pack: sources opened and none failed | 6 citations checked |
| PASS | assess_delivery_risk {"sample":"alpha-switchgear","goal":"Get the switchgear pack: returns a result that validates against the published schema | 6 ms, confidence 0.85, humanReviewRequired true |
| PASS | assess_delivery_risk {"sample":"alpha-switchgear","goal":"Get the switchgear pack: sources opened and none failed | 27 citations checked |
| PASS | verify_procurement_findings {"sample":"alpha-switchgear","goal":"Get the switchgear pack: returns a result that validates against the published schema | 10 ms, confidence 0.85, humanReviewRequired false |
| PASS | verify_procurement_findings {"sample":"alpha-switchgear","goal":"Get the switchgear pack: sources opened and none failed | 111 citations checked |
| PASS | analyse_bid_package {"sample":"beta-chiller","goal":"Chiller package"}: returns a result that validates against the published schema | 7 ms, confidence 0.95, humanReviewRequired true |
| PASS | analyse_bid_package {"sample":"beta-chiller","goal":"Chiller package"}: sources opened and none failed | 37 citations checked |
| PASS | calculate_material_requirements {"projectId":"12289f7d-ee44-4921-8cf9-e265aa4de796","horizon: returns a result that validates against the published schema | 6 ms, confidence 0, humanReviewRequired true |
| PASS | calculate_material_requirements {"projectId":"12289f7d-ee44-4921-8cf9-e265aa4de796","horizon: sources opened and none failed | 0 citations checked |
| PASS | calculate_material_requirements {"projectId":"12289f7d-ee44-4921-8cf9-e265aa4de796","horizon: returns a result that validates against the published schema | 5 ms, confidence 0, humanReviewRequired true |
| PASS | calculate_material_requirements {"projectId":"12289f7d-ee44-4921-8cf9-e265aa4de796","horizon: sources opened and none failed | 0 citations checked |
| PASS | calculate_material_requirements {"projectId":"12289f7d-ee44-4921-8cf9-e265aa4de796","horizon: returns a result that validates against the published schema | 4 ms, confidence 0, humanReviewRequired true |
| PASS | calculate_material_requirements {"projectId":"12289f7d-ee44-4921-8cf9-e265aa4de796","horizon: sources opened and none failed | 0 citations checked |
| PASS | generate_procurement_plan returns a plan | project, asOf, boqLines, materials, enquiries, lateOrders, workforce, cost, missing, method |
| PASS | Invalid input (horizonDays 5) is rejected, not guessed |  |
| PASS | A fabricated citation is caught by verification |  |
| PASS | MCP Inspector (CLI) lists all eight tools |  |
| PASS | MCP Inspector (CLI) calls assess_delivery_risk and the result validates |  |

Files: verification-run.json (all checks, tool list with input schemas), tool-call-transcript.json (every call and its full result).
Re-run: `node --import tsx scripts/mcp-verify.ts --inspector`
