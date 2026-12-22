---
name: bluapi
description: Discovers backend API contracts, cross-checks frontend API calls for UI blind spots, generates and executes negative and auth API tests, and writes honest execution reports. Use when verifying REST or GraphQL APIs, catching frontend-to-backend mismatches, or testing auth, ownership, and validation boundaries.
license: MIT
metadata:
  version: "3.0.0"
  author: "bluapi"
---

# bluapi — Evidence-Based API Discovery, Cross-Check & Testing Skill

`bluapi` operates on the **API / HTTP / GraphQL layer** to eliminate UI blind spots, automate negative and auth/ownership testing, and produce repeatable API test scripts plus honest execution reports.

## Relationship to `blupaw` & Strict Boundaries

| Concern | `bluapi` (This Skill) | `blupaw` (UI E2E Skill) | Audit Skills |
|---|---|---|---|
| **Layer** | API / HTTP / GraphQL | Browser / Desktop / Mobile UI | Security / Quality / Compliance |
| **Responsibilities** | Backend route & contract discovery, static frontend API call cross-check, direct API test generation & execution, honest API reports | UI selectors, user journeys, visual checks, screenshots & UI artifacts | Deep security, performance, or compliance audits |
| **Prohibited** | NO browser automation, NO UI selectors, NO screenshots | NO direct API test suites | — |

- **Full-Stack Verification Order:** Run `bluapi` first to verify API contracts and surface UI-to-API mismatches; `blupaw` can read `blu-result/bluapi/api-inventory.md` before running UI E2E flows.
- **No Auditing:** `bluapi` produces `blu-result/bluapi/api-inventory.md` and `blu-result/bluapi/reports/run test (X).md` as factual evidence that separate audit skills may consume.

## Non-Negotiable Rules

1. **Zero Fabrication:** NEVER invent endpoints, HTTP methods, fields, status codes, or auth rules. Every contract detail MUST cite an exact `file:line` reference. Mark any unconfirmable detail as `"unverified"`.
2. **Scoped 100% Coverage:** If the user specifies a prefix or module scope (e.g. `/api/notes` or `auth`), calculate 100% coverage against that scope; otherwise cover 100% of discovered backend endpoints.
3. **Stable Endpoint IDs:** Before writing `blu-result/bluapi/api-inventory.md`, read any existing `blu-result/bluapi/api-inventory.md` and preserve existing endpoint IDs (`EP-001`, ...) for matching `method + full path` (or GraphQL `Query`/`Mutation` name); assign new IDs only to newly discovered endpoints.
4. **Anti-Production Guard:** NEVER run destructive or mutating API tests against production URLs or production databases. Require a local, test, or staging target—or explicit user confirmation before proceeding.
5. **Honest Reporting:** Never claim `PASS` without real execution. If the server or test runner fails to start, record `BLOCKED` with exact logs. Redact tokens, passwords, and session cookies in all logs and reports.

---

## Mandatory 6-Stage Lifecycle

### Stage 1 — Discovery
1. Check `blu-result/bluarc/codebase-map.md` first (fallback: `.agents/codebase-map.md`) to locate backend entrypoints, route modules, controllers, middleware, schemas, and frontend API clients.
2. If no map exists, scan backend routes and frontend API call sites using [`references/discovery-rules.md`](references/discovery-rules.md) and [`references/frontend-crosscheck.md`](references/frontend-crosscheck.md).
3. Record static runtime context (framework, base URL/port, env vars, start command) from config/source files without starting the server yet.

### Stage 2 — Contract Verification
Read actual route definitions, controllers/handlers, validators, and auth middleware. Verify and cite `file:line` for:
- **Signature:** HTTP method + full mounted path (or GraphQL operation).
- **Auth & Authorization:** Public vs. Bearer JWT / API key / cookie+CSRF, required roles, and ownership checks (`record.userId === req.user.id`).
- **Request Contract:** Path params, query params, headers, required/optional body fields, types, and constraints.
- **Response Contract:** **ALL** status codes present in source code (e.g., `200`, `201`, `204`, `400`, `401`, `403`, `404`, `405`, `409`, `422`, `429`, `500`) and response payload shapes.

### Stage 3 — UI Blind-Spot Cross-Check (Static, No Browser)
Follow [`references/frontend-crosscheck.md`](references/frontend-crosscheck.md):
1. Scan frontend API calls (`fetch`, `axios`, `ky`, API wrappers, React Query/SWR, Next.js server actions, GraphQL clients, generated clients).
2. Normalize dynamic path segments, HTTP methods, `baseURL`/env prefixes, query/body fields, and auth headers.
3. Match each frontend call against the verified backend inventory and flag mismatches:
   - Missing backend endpoint (potential `404`)
   - Wrong HTTP method (potential `405`)
   - Missing required field or wrong type (potential `400`/`422`)
   - Missing auth header or wrong auth scheme (potential `401`/`403`)
   - Role/ownership mismatch (potential `403`)
   - Response shape mismatch
4. Save mismatches in `blu-result/bluapi/api-inventory.md` using [`references/api-inventory-template.md`](references/api-inventory-template.md), and generate direct API tests for every call shape used by the UI.
5. Note explicitly that static cross-checking does not replace UI E2E—`blupaw` is still required to verify real browser flows and live network behavior.

### Stage 4 — Test Planning & Generation
Load [`references/api-test-patterns.md`](references/api-test-patterns.md):
1. **Detect Existing Runner:** Prefer the project's existing test runner (Playwright `APIRequestContext`, Vitest/`supertest`, Jest/`supertest`, `pytest`+`httpx`, PHPUnit/Pest, `go test`, or GraphQL test patterns). Document unsupported stacks honestly.
2. **Test Matrix per Endpoint:** Cover Happy Path, Validation (`400`/`422`), Unauth (`401` missing/malformed/expired token), Forbidden (`403` User B ownership / insufficient role), Not Found (`404`), plus `405`, `409`, `429`, `500` where present in contract.
3. **Auth & Data Hygiene:** Obtain tokens dynamically via register/login (fallback: seeded/fixture users, env credentials, API key, cookie+CSRF); use User A and User B for ownership tests; use unique IDs per run; clean up created records and mark any uncleaned data.
4. **Save Repeatable Scripts:** Write test files to the project's versioned test directory (e.g. `tests/api/` or `tests/bluapi/` as `*.api.spec.ts` or `test_api_*.py`) — **never** inside `.gitignore`d `blu-result/`.

### Stage 5 — Live Execution
1. Display the list of endpoints and test cases to be executed.
2. If the server is not running, start it in the background, wait for health-check with a timeout, handle port-in-use conflicts, capture server logs, and terminate the background server cleanly when finished.
3. Execute the test runner with verbose output (`--reporter=list`, `--reporter=verbose`, `pytest -v`, `go test -v`, etc.). If the server or runner fails to start, record `BLOCKED` with exact logs and **never** claim `PASS`.

### Stage 6 — Honest Report & Handoff
Load [`references/report-template.md`](references/report-template.md):
1. Inspect `blu-result/bluapi/reports/` for existing `run test (N).md` files and write the new report to `blu-result/bluapi/reports/run test (N + 1).md` (starting at `1`).
2. Record metadata, exact command, total/passed/failed/skipped counts, endpoint coverage (including UI cross-check mismatches), per-endpoint matrix, redacted failure details (`expected`, `actual`, source `file:line`, raw output), and honest `PASS` / `FAIL` / `BLOCKED` status.
3. Update `.gitignore` so `blu-result/` is ignored while test scripts in `tests/api/` (or `tests/bluapi/`) remain version-controlled.
