---
name: bluapi
description: Discovers backend API contracts, cross-checks frontend API calls for UI blind spots, generates and executes negative and auth API tests, and writes honest execution reports. Use when verifying REST or GraphQL APIs, catching frontend-to-backend mismatches, or testing auth, ownership, and validation boundaries.
license: MIT
metadata:
  version: "3.2.0"
  author: "bluapi"
---

# bluapi — Evidence-Based API Discovery, Cross-Check & Testing Skill

`bluapi` operates on the **API / HTTP / GraphQL layer** to eliminate UI blind spots, automate negative and auth/ownership testing, and produce repeatable API test scripts plus honest execution reports.

## Execution Modes

Select the mode explicitly from the user's request before starting:

| Mode | Trigger / User Intent | Stages Executed | Server & Test Execution |
|---|---|---|---|
| `discovery-only` | User asks to map/discover/document API endpoints or contracts | Stages 1–2 + draft inventory | **NEVER** start server or run tests |
| `crosscheck-only` | User asks to check frontend-to-backend API mismatches | Stages 1–3 + cross-check inventory | **NEVER** start server or run tests |
| `generate-only` | User asks to generate API test scripts without running them | Stages 1–4 + test scripts | **NEVER** start server or run tests |
| `full-run` | User asks to test/verify APIs, run API tests, or catch regressions | Stages 1–6 (all stages) | Starts local/test server if needed and runs tests |

> **Mode Guard:** Never start a backend server or execute test runners in `discovery-only`, `crosscheck-only`, or `generate-only`.

## Relationship to `blupaw` & Strict Boundaries

| Concern | `bluapi` (This Skill) | `blupaw` (UI E2E Skill) | Audit Skills |
|---|---|---|---|
| **Layer** | API / HTTP / GraphQL | Browser / Desktop / Mobile UI | Security / Quality / Compliance |
| **Responsibilities** | Backend route & contract discovery, static frontend API call cross-check, direct API test generation & execution, honest API reports | UI selectors, user journeys, visual checks, screenshots & UI artifacts | Deep security, performance, or compliance audits |
| **Prohibited** | NO browser automation, NO UI selectors, NO screenshots | NO direct API test suites | — |

- **One-Way Handoff:** Run `bluapi` first to verify API contracts and surface UI-to-API mismatches; `blupaw` can read `blu-result/bluapi/api-inventory.md` before running UI E2E flows.
- **No Auditing:** `bluapi` produces `blu-result/bluapi/api-inventory.md` and `blu-result/bluapi/reports/run test (X).md` as factual evidence that separate audit skills may consume.

## Non-Negotiable Rules

1. **Zero Fabrication & Implicit Statuses:** NEVER invent endpoints, HTTP methods, fields, status codes, or auth rules. Explicit status codes MUST cite `file:line`; framework-implicit statuses (e.g., FastAPI `422`, Express `404`) MUST be marked `"implicit via <framework>"` and MUST NOT be claimed as runtime-verified until executed.
2. **Derived Payloads Only:** Derive valid request payloads from source validators, enums, defaults, seeds, or OpenAPI schemas. If unavailable, mark `"unverified"` and do not fabricate valid payloads.
3. **Scoped 100% Coverage:** If the user specifies a prefix or module scope (e.g. `/api/notes` or `auth`), calculate 100% coverage against that scope; otherwise cover 100% of discovered backend endpoints.
4. **Stable Endpoint & Test ID Policy:** Before writing `blu-result/bluapi/api-inventory.md`, read any existing inventory and preserve existing IDs (`EP-001`, ...) for matching `method + full path` (or GraphQL operation). Assign new IDs only to new endpoints; move deleted/relocated endpoints to `Removed / Moved Endpoints` rather than reusing IDs. Keep Test IDs (`T-001`, ...) bound to stable Endpoint IDs and never mix dynamic test statuses into static contracts until Stage 5 finalization.
5. **Anti-Production & DB Safety Guard:** NEVER run mutating tests against production URLs/DBs, and NEVER run database migrations or destructive seeds without explicit user permission.
6. **Never Edit App Source to Pass Tests:** Never modify application source code just to make a failing API test pass; report the real failure.
7. **Coverage & Status Aggregation Rules:**
   - **Valid `Test Status` Values:** `PASS`, `FAIL`, `BLOCKED`, `unverified`, `partial`, `N/A`.
   - **Endpoints Tested (%):** `(endpoints with >= 1 executed test case / total endpoints in scope) * 100`.
   - **Applicable Scenarios:** A negative/auth case is *applicable* iff the verified contract supports that condition (`401`/`403` on protected/role/ownership routes, `404` on parameterized resource routes, `400`/`422` on validated inputs).
   - **Endpoint Status:** `PASS` only if **all** applicable scenarios are executed and pass; if happy path passes but any applicable negative/auth case is missing or skipped, mark `partial`; if any executed case fails, mark `FAIL`.
   - **Overall Status:** `0` tests executed or server/runner failure = `BLOCKED`; any `FAIL` overrides `PASS` (`FAIL`); any skipped applicable case with 0 failures = `partial`; all applicable cases executed and passed = `PASS`. Always report `Skipped` count explicitly.
   - **GraphQL Status Mapping:** Map `errors[].extensions.code` on HTTP `200` (`UNAUTHENTICATED` -> `401`, `FORBIDDEN` -> `403`, `BAD_USER_INPUT` -> `400/422`, `NOT_FOUND` -> `404`).
   - **Redaction:** Redact tokens, passwords, API keys, and cookies (`***REDACTED***`) in all logs, `Raw Runner Output`, and reports.

---

## Mandatory Lifecycle

### Inventory Finalization Timeline
- **After Stage 2:** Write draft `blu-result/bluapi/api-inventory.md` (`Inventory Status: Draft`).
- **After Stage 3:** Update `blu-result/bluapi/api-inventory.md` with frontend mismatches (`Inventory Status: Cross-Checked`).
- **After Stage 5 (`full-run` only):** Finalize `Test IDs` and `Test Status` in `blu-result/bluapi/api-inventory.md` (`Inventory Status: Finalized`).

### Stage 1 — Discovery
1. Check `blu-result/bluarc/codebase-map.md` first (fallback: `.agents/codebase-map.md`) to locate backend entrypoints, route modules, controllers, middleware, schemas, and frontend API clients.
2. If no map exists, scan backend routes and frontend API call sites using [`references/discovery-rules.md`](references/discovery-rules.md) and [`references/frontend-crosscheck.md`](references/frontend-crosscheck.md).
3. Record static runtime context (framework, base URL/port, env vars actually read in code, start command) without starting the server.

### Stage 2 — Contract Verification
Read actual route definitions, controllers/handlers, validators, global error handlers, rate limiters, and auth middleware. Verify and cite `file:line` for signature, auth/ownership, request contract, and all explicit/implicit status codes, then write draft `blu-result/bluapi/api-inventory.md` using [`references/api-inventory-template.md`](references/api-inventory-template.md).

### Stage 3 — UI Blind-Spot Cross-Check (Static, No Browser)
Follow [`references/frontend-crosscheck.md`](references/frontend-crosscheck.md) to scan frontend calls, normalize paths/methods/payloads/headers, deduplicate call sites, classify mismatches (`UI-xxx` with severity/confidence and `UI-xxx -> T-xxx` mapping), and update `blu-result/bluapi/api-inventory.md`. Static cross-check does not replace `blupaw` E2E verification.

### Stage 4 — Test Planning & Generation
Load [`references/api-test-patterns.md`](references/api-test-patterns.md) to detect the project runner, generate repeatable negative/auth/IDOR/edge-case tests in `tests/api/` (or `tests/bluapi/`), and record any newly added test dependencies.

### Stage 5 — Live Execution (`full-run` only)
1. Display the list of endpoints and test cases to be executed.
2. Start the local/test server if not already running, wait for health-check with a bounded timeout, handle port-in-use conflicts, capture server logs, and terminate the background server cleanly (including child processes) after tests finish.
3. Run the test runner with verbose output, then finalize `Test IDs` and `Test Status` in `blu-result/bluapi/api-inventory.md`.

### Stage 6 — Honest Report & Handoff (`full-run` only)
Load [`references/report-template.md`](references/report-template.md) and write `blu-result/bluapi/reports/run test (N + 1).md` with full metadata, coverage summary, per-endpoint matrix, `UI-xxx -> T-xxx` results, redacted failure details, cleanup status, blockers, and redacted `Raw Runner Output`. Ensure `blu-result/` is in `.gitignore` while test scripts in `tests/api/` remain versioned.
