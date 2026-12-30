---
name: bluapi
description: Discovers backend API contracts across REST, GraphQL, tRPC, Server Actions, and Supabase Edge Functions, cross-checks frontend API calls for UI blind spots, generates/runs negative and auth API tests, and writes honest reports. Works across Node, Deno, Python, Go, Rust, PHP, Java, C#, Ruby, Dart, Elixir, and Zero-CLI vibe-coding tools.
license: MIT
metadata:
  version: "3.7.0"
  author: "bluapi"
---

# bluapi — Evidence-Based API Discovery, Cross-Check & Testing Skill

`bluapi` operates on the **API / HTTP / GraphQL / tRPC / Server-Action / Edge-Function layer** across languages and vibe-coding stacks to eliminate UI blind spots, automate negative and auth/ownership testing, and produce repeatable API test scripts plus honest execution reports.

## Execution Modes

Select the mode explicitly from the user's request before starting:

| Mode | Trigger / User Intent | Stages Executed | Server & Test Execution |
|---|---|---|---|
| `discovery-only` | User asks to map/discover/document API endpoints or contracts | Stages 1–2 + `Draft` inventory | **NEVER** start server or run tests |
| `crosscheck-only` | User asks to check frontend-to-backend API mismatches | Stages 1–3 + `Cross-Checked` inventory | **NEVER** start server or run tests |
| `generate-only` | User asks to generate API test scripts without running them | Stages 1–4 + `Cross-Checked` inventory + test scripts | **NEVER** start server or run tests |
| `full-run` | User asks to test/verify APIs, run smoke/functional/integration/security/fuzz/regression tests | Stages 1–6 (all stages) | Starts local/test server if needed and runs tests |
| `load-test` / `stress-test` | User asks to benchmark API capacity, latency (`p95`/`p99`), RPS, or stress/spike resilience | Stages 1–2 + Stage 5 Safety Preflight + Load/Stress Runner + Stage 6 Report | Opt-in only; **NEVER** run against production without explicit permission |

> **Mode Guard:** Never start a backend server or execute test runners in `discovery-only`, `crosscheck-only`, or `generate-only`. Never run `load-test` or `stress-test` without passing Stage 5 Target Safety Preflight.

## Relationship to `blupaw` & Strict Boundaries

| Concern | `bluapi` (This Skill) | `blupaw` (UI E2E Skill) | Audit Skills |
|---|---|---|---|
| **Layer** | API / HTTP / GraphQL / tRPC / Edge Functions | Browser / Desktop / Mobile UI | Deep Compliance / Infra Audits |
| **Responsibilities** | Backend route & contract discovery, static frontend API call cross-check, Smoke, Functional, Integration workflows, Regression delta, OWASP API Security probes, Deterministic Fuzzing, and opt-in Load/Stress benchmarking | UI selectors, user journeys, visual checks, screenshots & UI artifacts | Deep compliance, infra, or manual pen-test audits |
| **Prohibited** | NO browser automation, NO UI selectors, NO screenshots | NO direct API test suites | — |

- **One-Way Handoff:** Run `bluapi` first to verify API contracts and surface UI-to-API mismatches; `blupaw` can read `blu-result/bluapi/api-inventory.md` before running UI E2E flows.
- **Evidence Output:** `bluapi` produces `blu-result/bluapi/api-inventory.md` and `blu-result/bluapi/reports/run test (X).md` as factual evidence that `blupaw` or separate audit skills may consume.

## Non-Negotiable Rules

1. **Zero Fabrication & Implicit Statuses:** NEVER invent endpoints, HTTP methods, fields, status codes, or auth rules. Explicit status codes MUST cite `file:line`; framework-implicit statuses (e.g., FastAPI `422`, Express `404`) MUST be marked `"implicit via <framework>"` and MUST NOT be claimed as runtime-verified until executed.
2. **Derived Payloads Only:** Derive valid request payloads from source validators, enums, defaults, seeds, or OpenAPI schemas. If unavailable, mark `"unverified"` and do not fabricate valid payloads.
3. **Scoped 100% Coverage & Large-Backend Batching:** If the user specifies a prefix or module scope (e.g. `/api/notes` or `auth`), calculate 100% coverage against that scope; otherwise cover 100% of discovered backend endpoints. For large backends (>30 endpoints without a prefix filter), process discovery, contract verification, and test generation in module/router batches to avoid context truncation, then merge all batches into one unified `blu-result/bluapi/api-inventory.md` and one aggregated `run test (X).md` report.
4. **Stable Endpoint & Test ID Policy:** Before writing `blu-result/bluapi/api-inventory.md`, read any existing inventory and preserve existing `EP-xxx` IDs for matching `method + full path` (or GraphQL operation). Preserve `T-xxx` IDs across runs for matching `(EP-xxx / UI-xxx, scenario)`; if a test is removed or relocated, retire its `T-xxx` ID rather than recycling it. Move deleted/relocated endpoints to `Removed / Moved Endpoints`. Never mix dynamic test statuses into static contracts before Stage 5 finalization. **Test Naming & Mapping Contract:** Every generated API test title/name MUST begin with its inventory `T-xxx` ID (e.g. `T-008 EP-004 POST /api/notes -> 201 Happy Path`) so runner output maps deterministically; language identifiers that forbid hyphens MUST use the framework-equivalent mapping documented in [`references/api-test-patterns.md`](references/api-test-patterns.md) and Stage 5. Suite/`describe` container events are NEVER tests and MUST NOT satisfy a required `T-xxx` ID even when the suite name starts with `T-xxx`.
5. **Anti-Production, DB Safety & Target Preflight:** NEVER run mutating tests against production URLs/DBs, and NEVER run database migrations or destructive seeds without explicit user permission. Before starting any server or issuing a request, run the **Stage 5 Target Safety Preflight** (`<installed-skill>/scripts/safety-preflight.mjs`): parse the base URL, inspect `process.env` plus `.env*` files, and allow only loopback/private hosts by default; reject public/non-local targets or production indicators (`NODE_ENV=production`, `.env.production`, remote DB URLs, etc.) unless the user explicitly opts in. Record the preflight host, classification, indicators, result, and reasons in the report.
6. **Never Edit App Source to Pass Tests:** Never modify application source code just to make a failing API test pass; report the real failure.
7. **Timeouts, Retries & Cleanup Honesty:** Every request/test MUST have an explicit timeout. Never retry assertion failures. Retry transport errors/timeouts at most once and mark the test `flaky`; a retry MUST NOT silently convert `FAIL` into `PASS` (a flaky retry keeps the overall report non-`PASS`, at best `partial`). Cleanup MUST run in `finally` / `afterAll` even when tests fail, MUST verify cleanup by re-querying or deleting and confirming absence, and MUST record the result. Cleanup failure yields non-`PASS` (`partial` when no test failed; `FAIL` when a test also failed; `BLOCKED` when the runner/server failed) and MUST list uncleaned records.
8. **Status Precedence:** `BLOCKED` (safety preflight, server startup/health/port failure, runner missing/crash, reporter failure, no tests collected, or `0` required executed tests) > `FAIL` (any executed mapped/unmapped assertion failure) > `partial` (skipped/todo/xfail/xpass/incomplete, missing required test, unmapped test, partial/unverified endpoint, UI mismatch unverified, flaky retry, or cleanup failure) > `PASS`. When a test failure coincides with a runner crash or server failure, the report is `BLOCKED`; invalidated observed counts (including observed failures) go under `Observed (not accepted)`.
9. **Regression, OpenAPI & GraphQL Evidence:** Every full-run report MUST include a **Regression Delta** section (new failures, fixed failures, new/removed endpoints and tests, new unmapped tests). When an OpenAPI/Swagger spec exists, cross-verify it against source and record the contract diff. For GraphQL, inventory every `Query`/`Mutation` operation with auth/ownership per field, verify `errors[].extensions.code`, and record introspection/SDL rules.
10. **Coverage & Status Aggregation Rules:**
   - **Valid `Test Status` Values:** `PASS`, `FAIL`, `BLOCKED`, `unverified`, `partial`, `N/A`.
   - **Executed Test Definition:** An executed test is a mapped `T-xxx` test with `PASS` or `FAIL`; `SKIP`, `TODO`, and suite/`describe` container events are NOT executed tests.
   - **Endpoints Tested (%):** `(endpoints with >= 1 executed PASS/FAIL test / total endpoints in scope) * 100`. An endpoint whose tests are all `SKIP`/`TODO` is NOT counted as tested and is `BLOCKED` during `full-run`.
   - **Fully Verified Endpoints (Contract Coverage %):** `(endpoints with Test Status == PASS / total endpoints in scope) * 100`. Do not conflate `100% Endpoints Tested` with `100% Contract Coverage`.
   - **UI Mismatch Verification:** `(UI-xxx mapped tests with PASS / total UI-xxx mismatches)`. `TODO`/`SKIP` never satisfies UI mismatch verification.
   - **Applicable Scenarios:** A negative/auth case is *applicable* iff the verified contract supports that condition (`401`/`403` on protected/role/ownership routes, `404` on parameterized resource routes, `400`/`422` on validated inputs).
   - **Untested / Out-of-Scope `N/A`:** `N/A` applies ONLY to endpoints excluded from scope or out-of-scope protocols (`gRPC`/binary `WebSocket`/`SOAP`). An in-scope endpoint with `0` executed tests during `full-run` MUST be `BLOCKED` or `unverified` — never `N/A` or `PASS`.
   - **Endpoint Status:** `PASS` only if **all** applicable scenarios are executed and pass; if some tests execute and pass while any applicable case is `SKIP`/`TODO` or missing, mark `partial`; if all tests are `SKIP`/`TODO`, mark `BLOCKED`; if any executed case fails, mark `FAIL`.
   - **Overall Status:** `0` required in-scope executed tests (`PASS`+`FAIL`) even when `SKIP`/`TODO > 0` or unmapped tests pass, or server/runner/reporter/preflight failure = `BLOCKED` (with verified executed/passed/failed counts set to `0`, invalidated observations noted separately under `Observed (not accepted)`, and a stage-specific blocker such as `Target Safety Preflight`, `All Tests Skipped`, `No Required Tests Executed`, `No Tests Collected`, `Server Startup`, `Runner Missing`, or `Runner Failure`); any executed mapped or unmapped test failure overrides `PASS` (`FAIL`); any `partial`/`unverified`/`BLOCKED` endpoint, missing required `EP-xxx`/`UI-xxx` test ID, `SKIP`/`TODO`/`xfail`/`xpass`/`incomplete > 0`, flaky retry, cleanup failure, or unmapped test with `0` failures = `partial`; `PASS` ONLY if all endpoints `PASS`, all `UI-xxx` mapped tests `PASS`, `0` failed, `0` skipped/todo, `0` unmapped, `0` flaky, cleanup verified, and `Fully Verified == total endpoints`. Always report mapped required `Passed`/`Failed` separately from `Unmapped Tests Passed`/`Failed`/`Skipped`, and report `Skipped/TODO` count explicitly. **Xfail/xpass/todo/incomplete are never `PASS`.**
   - **Safe Rendering & Redaction:** Redact tokens, passwords, API keys, CSRF/session secrets, cookies, escaped JSON arrays/objects/null, quoted `Bearer`/`Basic` values, and single-quoted/dotted/spaced sensitive keys (`***REDACTED***`) across all dynamic fields (`Expected`, `Actual`, `message`, `blockerError`, unmapped test names, `Raw Runner Output`). Render dynamic values inside length-safe fenced code blocks or inline text that escapes `<`, `>`, `&`, backticks, newlines, `#`, and `|` to prevent Markdown/HTML injection. Ignore suite/`describe` container events in runner parsing.

---

## Mandatory Lifecycle

### Inventory Finalization Timeline
- **After Stage 2 (`discovery-only` or before Stage 3):** Write `Draft` `blu-result/bluapi/api-inventory.md` (`Inventory Status: Draft`, no cross-check section, `Test Status: unverified`).
- **After Stage 3 (`crosscheck-only` / `generate-only` / before Stage 5):** Update `blu-result/bluapi/api-inventory.md` with frontend mismatches (`Inventory Status: Cross-Checked`, `Test Status: unverified`).
- **After Stage 5 (`full-run` only):** Finalize `Test IDs` and `Test Status` from actual test execution results (`Inventory Status: Finalized` — `PASS`, `FAIL`, `partial`, or `BLOCKED`).

### Stage 1 — Discovery
1. Check `blu-result/bluarc/codebase-map.md` first (fallback: `.agents/codebase-map.md`) to locate backend entrypoints, route modules, controllers, middleware, schemas, and frontend API clients.
2. If no map exists, scan backend routes and frontend API call sites using [`references/discovery-rules.md`](references/discovery-rules.md) and [`references/frontend-crosscheck.md`](references/frontend-crosscheck.md).
3. Record static runtime context (framework, base URL/port, env vars actually read in code, start command) without starting the server.

### Stage 2 — Contract Verification
Read actual route definitions, controllers/handlers, validators, global error handlers, rate limiters, and auth middleware. Verify and cite `file:line` for signature, auth/ownership, request contract, and all explicit/implicit status codes, then write `Draft` `blu-result/bluapi/api-inventory.md` using [`references/api-inventory-template.md`](references/api-inventory-template.md).

### Stage 3 — UI Blind-Spot Cross-Check (Static, No Browser)
Follow [`references/frontend-crosscheck.md`](references/frontend-crosscheck.md) to scan frontend calls, normalize paths/methods/payloads/headers, deduplicate call sites, classify mismatches (`UI-xxx` with severity/confidence and `UI-xxx -> T-xxx` mapping), and update `blu-result/bluapi/api-inventory.md` (`Cross-Checked`). Static cross-check does not replace `blupaw` E2E verification.

### Stage 4 — Test Planning & Generation
Load [`references/api-test-patterns.md`](references/api-test-patterns.md) to detect the project runner, generate repeatable tests in `tests/api/` (or `tests/bluapi/`) covering **Smoke, Functional, Multi-Step Integration Workflows, Negative/Edge-Case, OWASP API Security Probes (Injection, Mass Assignment, CORS/Headers, JWT Tampering, IDOR/RBAC), Deterministic Fuzzing (Crash/500 Detection)**, and—when `load-test` or `stress-test` mode is requested—**Load/Stress Benchmarks**, and record any newly added test dependencies. Keep generated test files in `tests/api/` **self-contained** (do not hardcode imports from `~/.codex/` or `<installed-skill>/` inside project tests so CI and teammates can run them cleanly); reserve `<installed-skill>/scripts/*.mjs` (or `<installed-skill>/scripts/bluapi_cli.py` on Python-only/non-Node machines, plus [`references/zero-cli-prompt.md`](references/zero-cli-prompt.md) for browser builders) for agent orchestration during Stages 5–6. Every generated test MUST be named with its inventory `T-xxx` ID first (e.g. `T-008 EP-004 POST /api/notes -> 201 Happy Path`); for language identifiers that forbid hyphens, use the documented framework-equivalent mapping (`test_T_xxx_...` for pytest/PHPUnit/Rust/Dart, `t.Run("T-xxx ...")` for Go subtests) so Stage 5 can map every result back to a `T-xxx` ID. Every test MUST assert the response contract: status code, `Content-Type`, required shape/fields and field types, empty body for `204`, error body shape, and absence of sensitive fields (`password`/hash/token) in responses; include a bounded per-request/per-test timeout, cleanup in `finally`/`afterAll`, and the reporter command that emits machine-readable results.

### Stage 5 — Live Execution (`full-run` only)
1. **Target Safety Preflight:** Display the endpoints and test cases to be executed, then parse the target base URL and run the safety preflight (`<installed-skill>/scripts/safety-preflight.mjs` or `python <installed-skill>/scripts/bluapi_cli.py safety-preflight`; if neither Node nor Python is present, apply the same loopback/private + `.env` check manually). Default to loopback/private hosts only; reject public/non-local targets or production indicators (`NODE_ENV=production`, `.env.production`, `.env` entries, production DB URLs) unless the user explicitly opts in. If blocked, do not start the server or run tests; write a `BLOCKED` report with `Stage: Target Safety Preflight` and the recorded result/reasons.
2. Start the local/test server if not already running, wait for health-check with a bounded timeout, handle port-in-use conflicts, capture server logs, and terminate the background server cleanly (including child processes) after tests finish even on failure.
3. Run the test runner with verbose output and a machine-readable reporter (for `node --test`, use `<installed-skill>/scripts/node-json-reporter.mjs`), discard suite/`describe` container events, map each executed test to its `T-xxx` ID from the name prefix (or documented framework equivalent), normalize framework statuses (`skip`/`fixme`/`todo`/`xfail`/`xpass`/`incomplete` never `PASS`), reject duplicate `T-xxx` results, separate unmapped tests, and finalize `Test IDs` and `Test Status` in `blu-result/bluapi/api-inventory.md` from actual observed results. Enforce per-request/per-test timeouts; retry only transport/timeout errors at most once and mark retries `flaky`; never retry assertion failures. Verify cleanup after execution and list any uncleaned records.

### Stage 6 — Honest Report & Handoff (`full-run` only)
Load [`references/report-template.md`](references/report-template.md) and render `blu-result/bluapi/reports/run test (N + 1).md` (via `<installed-skill>/scripts/render-report.mjs --generate ...`, `python <installed-skill>/scripts/bluapi_cli.py generate ...`, or directly using the template when no script runtime is present) with full metadata, `Target Safety Preflight`, both coverage metrics (`Endpoints Tested` and `Fully Verified Endpoints`), per-endpoint matrix, `UI-xxx -> T-xxx` results, redacted failure details, `Flaky Tests`, `Regression Delta`, verified cleanup status with uncleaned records, blockers, and redacted `Raw Runner Output`. Validate inventory/report consistency with `<installed-skill>/scripts/validate-artifacts.mjs` (or `bluapi_cli.py validate-artifacts`). Ensure `blu-result/` is in `.gitignore` while test scripts in `tests/api/` remain versioned.

### Optional CI/CD Integration (On Request Only)
If the user explicitly requests GitHub Actions / CI/CD integration, load [`references/ci-workflow-template.yml`](references/ci-workflow-template.yml) and generate a workflow file (e.g., `.github/workflows/bluapi-tests.yml`) that runs `tests/api` automatically on `push` and `pull_request`. Do not create CI files unless requested by the user.
