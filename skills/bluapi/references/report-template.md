# API Test Report Template

Save every execution report to:

```text
blu-result/bluapi/reports/run test (X).md
```

**Numbering, Coverage & Aggregation Rules:**
1. Inspect `blu-result/bluapi/reports/` for existing `run test (<N>).md` files and write `run test (<N + 1>).md` (starting at `1`).
2. **Coverage & Count Metrics:**
   - **Executed Tests:** mapped required `T-xxx` tests with `PASS` + `FAIL` only (`SKIP`, `TODO`, and suite/`describe` container events are not counted as executed).
   - **Endpoints Tested (%):** `(endpoints with >= 1 executed PASS/FAIL test / total endpoints in scope) * 100`.
   - **Fully Verified Endpoints (%):** `(endpoints with Test Status == PASS / total endpoints in scope) * 100`.
   - **UI Mismatch Verification:** `(UI-xxx mapped tests with PASS / total UI-xxx mismatches)`.
   - **Required Tests Executed / Passed:** mapped required `T-xxx` tests executed/passed out of total required IDs.
   - **Passed / Failed:** mapped required tests only; unmapped tests are reported separately under `Unmapped Tests Passed` / `Unmapped Tests Failed` / `Unmapped Tests Skipped`. `Total Test Cases Executed` includes both mapped and unmapped `PASS`/`FAIL`.
   - **Flaky Tests (retried):** mapped or unmapped tests whose transport/timeout retry succeeded; any flaky retry prevents `PASS` (at best `partial`). Assertion failures are never retried.
   - **Cleanup Verification:** `PASS` (cleanup executed and verified), `FAIL` (cleanup failed; list uncleaned records), or `Not executed` (no tests executed / blocked before tests). Cleanup failure prevents `PASS`.
3. **Overall Status Aggregation & Precedence:** `BLOCKED` (target safety preflight, server/runner/reporter failure, or `0` required in-scope executed tests — even when unmapped tests pass or `SKIP`/`TODO > 0`) > `FAIL` (any executed mapped or unmapped test failure) > `partial` (skipped/todo/xfail/xpass/incomplete, missing required `EP-xxx`/`UI-xxx` test ID, unmapped test, `partial`/`unverified`/`BLOCKED` endpoint, flaky retry, or cleanup failure) > `PASS`.
   - On `BLOCKED`, report verified executed/passed/failed counts as `0`, record invalidated runner counts (including observed failures) under `Observed (not accepted)`, and set `Stage` to the actual blocker: `Target Safety Preflight`, `All Tests Skipped`, `No Required Tests Executed`, `No Tests Collected`, `Server Startup`, `Health-Check Timeout`, `Port In Use`, `Runner Missing`, `Runner Failure`, or `Data Cleanup`. When a test failure coincides with a runner crash/server failure, `BLOCKED` takes precedence over `FAIL`.
   - Cleanup failure alone -> `partial`; cleanup failure plus a failed test -> `FAIL`; cleanup failure with runner/server crash -> `BLOCKED`, always listing uncleaned records.
   - `PASS` ONLY if all endpoints `PASS`, all `UI-xxx` mapped tests `PASS`, `0` failed, `0` skipped/todo/xfail/xpass/incomplete, `0` unmapped, `0` flaky, cleanup verified, and `Fully Verified == total endpoints`.
   - Distinguish `SKIP (explicit skip; not executed)`, `SKIP (TODO; not executed)`, `SKIP (xfail)` / `SKIP (xpass)` / `SKIP (incomplete)`, and `unverified (missing from runner output)` in details/matrix cells. Xfail/xpass/todo/incomplete are NEVER `PASS`.
4. **GraphQL Error Code Mapping (on HTTP `200`):**
   - `UNAUTHENTICATED` -> `401`
   - `FORBIDDEN` -> `403`
   - `BAD_USER_INPUT` / `GRAPHQL_VALIDATION_FAILED` / `BAD_REQUEST` -> `400/422`
   - `NOT_FOUND` -> `404`
   - `CONFLICT` -> `409`
   - `TOO_MANY_REQUESTS` -> `429`
   - `INTERNAL_SERVER_ERROR` -> `500`
5. **Regression Delta:** Compare with the previous report (`run test (N).md`) and record new failures, fixed failures, new/removed endpoints and tests, and new unmapped tests. On the first run, use `none (first report)` as the baseline.
6. **OpenAPI & GraphQL Reporting:** When an OpenAPI/Swagger spec exists, include its spec-vs-source verification result and contract diff (matching, spec-only, source-only, mismatch). For GraphQL, include per-operation inventory (`Query`/`Mutation`), per-field auth/ownership, `errors[].extensions.code` expectations, and introspection/SDL rules.
7. **Redaction & Safe Rendering Rule:** Replace secrets with `***REDACTED***` in all dynamic fields (`Expected`, `Actual`, `message`, `blockerError`, unmapped test names, `Raw Runner Output (Redacted)`), including escaped JSON arrays/objects/null, quoted `Bearer`/`Basic` values, single-quoted/dotted/spaced sensitive keys, `refresh_token`, `id_token`, `client_secret`, and `set-cookie`. Use the installed `scripts/redact.mjs` helper as the single source of truth. Render dynamic values inside length-safe fenced code blocks or escape `<`, `>`, `&`, backticks, newlines, `#`, and `|` in inline text to prevent Markdown/HTML injection. Ignore suite/`describe` container events when counting tests. Validate the final artifacts with `scripts/validate-artifacts.mjs`.

---

```markdown
# bluapi Test Run Report — Run #<X>

## Metadata
- **Run Number:** <X>
- **Timestamp:** <YYYY-MM-DD HH:MM:SS TZ>
- **Target Project:** <project name / path>
- **Execution Mode:** full-run
- **Scope:** <Full Backend | prefix/module>
- **Framework Detected:** <Express.js | NestJS | Next.js | tRPC | Supabase | SvelteKit | Nuxt | FastAPI | Flask | Django | Laravel | Rails | Go | Rust | Spring | ASP.NET | Dart Frog | Phoenix | Deno | GraphQL>
- **Base URL:** <http://127.0.0.1:PORT>
- **Test Runner:** <Playwright | Vitest | Jest | pytest | PHPUnit | go test | Rust cargo test | .NET dotnet test (TRX) | Java JUnit | Ruby RSpec | Dart test | Deno test | Elixir ExUnit | Node built-in test runner>
- **New Test Dependencies Added:** <None | list>
- **Test Script Location:** `<tests/api/...>`
- **Command Executed:** `<exact command run | Not executed>`
- **Overall Status:** <PASS | FAIL | partial | BLOCKED>

## Target Safety Preflight
- **Base URL:** <http://127.0.0.1:PORT | https://...>
- **Host:** <parsed hostname>
- **Classification:** <loopback/private (allowed by default) | public/non-local>
- **Production Indicators:** <None | NODE_ENV=production; .env.production; DATABASE_URL points to non-local host ...>
- **Result:** <ALLOWED | BLOCKED>
- **Reasons:** <None | rejection reasons>

## Endpoint & UI Cross-Check Summary
- **Total Endpoints in Scope:** <count>
- **Endpoints Tested:** <count> (<percentage>%)
- **Fully Verified Endpoints (Contract Coverage):** <count> (<percentage>%)
- **UI Mismatch Verification:** <verified>/<total> (<percentage>%)
- **UI Blind-Spot Mismatches Detected:** <count>
- **Total Test Cases Executed:** <mapped + unmapped PASS/FAIL>
- **Required Tests Executed:** <count>/<total required T-xxx>
- **Required Tests Passed:** <count>/<total required T-xxx>
- **Passed:** <mapped required PASS count>
- **Failed:** <mapped required FAIL count>
- **Skipped (SKIP/TODO):** <count>
- **Unmapped Tests Passed:** <count>
- **Unmapped Tests Failed:** <count>
- **Unmapped Tests Skipped:** <count>
- **Flaky Tests (retried):** <count>
- **Observed (not accepted):** <None | invalidated counts + blocker reason>

## Per-Endpoint Results Matrix

| ID | Method | Path | Auth | Happy | 400/422 | 401 | 403 | 404 | Other | Status | Severity | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `EP-001` | `POST` | `/api/auth/register` | Public | PASS | PASS | N/A | N/A | N/A | `409: PASS` | `PASS` | — | `T-001..T-003` |
| `EP-005` | `DELETE` | `/api/notes/:id` | Bearer | PASS | N/A | PASS | PASS | PASS | — | `PASS` | — | `T-013..T-016` |

## UI Blind-Spot Mismatch Results (`UI-xxx -> T-xxx`)

| Mismatch ID | Mapped Test ID | Frontend Call Site | Expected Risk | Severity | Direct API Test Outcome |
|---|---|---|---|---|---|
| `UI-001` | `T-012` | `frontend/apiClient.js:13` | `404` | `Medium` | `PASS` (Confirmed `404 Not Found`) |

## Failure & Error Details

| Finding ID | Endpoint / Test | Severity | Expected | Actual | Source Reference |
|---|---|---|---|---|---|
| `API-01` | `<EP-xxx / T-xxx>` | `<Critical \| High \| Medium \| Low>` | `<expected>` | `<actual>` | `<file:line>` |

- *(Write `None` when 0 failures/skipped.)* Include missing/non-executed required tests with `SKIP (explicit skip; not executed; prevents PASS)`, `SKIP (TODO; not executed; prevents PASS)`, `SKIP (xfail; ...)`, `SKIP (xpass; ...)`, `SKIP (incomplete; ...)`, or `unverified (missing from runner output; prevents PASS)`.

### Severity Guide
- **`Critical`**: Auth/ownership bypass (`401`/`403` missing), data corruption/crash, or secret exposure.
- **`High`**: Core endpoint failure (`500` on valid input), broken primary contract, or missing critical validation.
- **`Medium`**: Minor contract mismatch, non-critical status code discrepancy, or UI blind-spot edge case.
- **`Low`**: Cosmetic response metadata, minor warning, or non-blocking documentation drift.

## Flaky Tests

- None (or list each retried test with its status, retry details, and why the retry never converts a `FAIL` to `PASS` silently).

## Regression Delta
- **Baseline:** <run #N | none (first report)>
- **New Failures:** <list | None>
- **Fixed Failures:** <list | None>
- **New Endpoints:** <list | None>
- **Removed Endpoints:** <list | None>
- **New Tests:** <list | None>
- **Removed Tests:** <list | None>
- **New Unmapped Tests:** <list | None>

## OpenAPI / GraphQL Contract Verification (when applicable)
- **OpenAPI / Swagger Diff:** <Not present | spec path + match/mismatch summary>
- **GraphQL Operations:** <Not present | per-operation auth/ownership/extensions.code/introspection-SDL summary>

## Security & Fuzzing Summary (when applicable)
- **Security Probes Executed:** <count | Not executed>
- **Security Findings:** <count | None>
- **Fuzz Cases Executed:** <count | Not executed>
- **Unhandled 5xx / Crashes Detected:** <count | 0>

## Load / Stress Performance Metrics (when applicable)
- **Performance Mode:** <load-test | stress-test | Not executed>
- **Tool / Runner:** <k6 | autocannon | built-in worker pool | Not executed>
- **Virtual Users / Concurrency:** <count | N/A>
- **Duration (s):** <seconds | N/A>
- **Total Requests / RPS:** <count | rps>
- **Latency (p50 / p95 / p99 ms):** <p50 / p95 / p99>
- **Error Rate (%):** <pct%>
- **Thresholds Passed:** <PASS | FAIL | Not executed>

## Data Cleanup Status
- **Cleanup Verification:** <PASS | FAIL | Not executed>
- **Cleaned Records:** <summary or "Not executed">
- **Uncleaned Records (if any):** <list or "None">

## Server / Environment Blockers (When Status is BLOCKED)
- **Stage:** <None | Target Safety Preflight | Server Startup | Health-Check Timeout | Port In Use | Runner Missing | Runner Failure | No Tests Collected | All Tests Skipped | No Required Tests Executed | Data Cleanup>
- **Error Observed:** <None or exact redacted stderr / server log>

## Raw Runner Output (Redacted)
```text
<exact test runner output with any Bearer tokens, passwords, API keys, or cookies replaced by ***REDACTED***>
```
```
