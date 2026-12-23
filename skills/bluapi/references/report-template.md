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
3. **Overall Status Aggregation:**
   - `0` required in-scope executed tests (even when unmapped tests pass or `SKIP`/`TODO > 0`) or server/runner/reporter failure -> `BLOCKED` (report verified executed/passed/failed counts as `0`, record invalidated runner counts under `Observed (not accepted)`, and set `Stage` to the actual blocker: `All Tests Skipped`, `No Required Tests Executed`, `No Tests Collected`, `Server Startup`, `Health-Check Timeout`, `Port In Use`, `Runner Missing`, or `Runner Failure`)
   - Any executed mapped or unmapped test failed -> `FAIL`
   - `0` failures, but >= 1 `SKIP`/`TODO`, missing required `EP-xxx`/`UI-xxx` test ID, unmapped test, or `partial`/`unverified`/`BLOCKED` endpoint -> `partial`
   - All endpoints `PASS`, all `UI-xxx` mapped tests `PASS`, `0` failed, `0` skipped/todo, `0` unmapped -> `PASS`
   - Distinguish `SKIP (explicit skip; not executed)`, `SKIP (TODO; not executed)`, and `unverified (missing from runner output)` in details/matrix cells.
4. **GraphQL Error Code Mapping (on HTTP `200`):**
   - `UNAUTHENTICATED` -> `401`
   - `FORBIDDEN` -> `403`
   - `BAD_USER_INPUT` / `GRAPHQL_VALIDATION_FAILED` / `BAD_REQUEST` -> `400/422`
   - `NOT_FOUND` -> `404`
   - `CONFLICT` -> `409`
   - `TOO_MANY_REQUESTS` -> `429`
   - `INTERNAL_SERVER_ERROR` -> `500`
5. **Redaction & Safe Rendering Rule:** Replace secrets with `***REDACTED***` in all dynamic fields (`Expected`, `Actual`, `message`, `blockerError`, unmapped test names, `Raw Runner Output (Redacted)`), including escaped JSON arrays/objects/null, quoted `Bearer`/`Basic` values, and single-quoted/dotted/spaced sensitive keys. Render dynamic values inside length-safe fenced code blocks or escape `<`, `>`, `&`, backticks, newlines, `#`, and `|` in inline text to prevent Markdown/HTML injection. Ignore suite/`describe` container events when counting tests.

---

```markdown
# bluapi Test Run Report — Run #<X>

## Metadata
- **Run Number:** <X>
- **Timestamp:** <YYYY-MM-DD HH:MM:SS TZ>
- **Target Project:** <project name / path>
- **Execution Mode:** full-run
- **Scope:** <Full Backend | prefix/module>
- **Framework Detected:** <Express.js | NestJS | Next.js | FastAPI | Django | Laravel | Rails | Go | Spring | ASP.NET | GraphQL>
- **Base URL:** <http://127.0.0.1:PORT>
- **Test Runner:** <Playwright | Vitest | Jest | pytest | PHPUnit | go test | Node built-in test runner>
- **New Test Dependencies Added:** <None | list>
- **Test Script Location:** `<tests/api/...>`
- **Command Executed:** `<exact command run | Not executed>`
- **Overall Status:** <PASS | FAIL | partial | BLOCKED>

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
- **Observed (not accepted):** <None | invalidated counts + blocker reason>

## Per-Endpoint Results Matrix

| ID | Method | Path | Auth | Happy | 400/422 | 401 | 403 | 404 | Other | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `EP-001` | `POST` | `/api/auth/register` | Public | PASS | PASS | N/A | N/A | N/A | `409: PASS` | `PASS` | `T-001..T-003` |
| `EP-005` | `DELETE` | `/api/notes/:id` | Bearer | PASS | N/A | PASS | PASS | PASS | — | `PASS` | `T-013..T-016` |

## UI Blind-Spot Mismatch Results (`UI-xxx -> T-xxx`)

| Mismatch ID | Mapped Test ID | Frontend Call Site | Expected Risk | Direct API Test Outcome |
|---|---|---|---|---|
| `UI-001` | `T-012` | `frontend/apiClient.js:13` | `404` | `PASS` (Confirmed `404 Not Found`) |

## Failure & Error Details

- None (or list each failing case with `Endpoint`, `Expected`, `Actual`, `Source Reference`, and redacted error output).

## Data Cleanup Status
- **Cleaned Records:** <summary or "Not executed">
- **Uncleaned Records (if any):** <list or "None">

## Server / Environment Blockers (When Status is BLOCKED)
- **Stage:** <None | Server Startup | Health-Check Timeout | Port In Use | Runner Missing | Runner Failure | No Tests Collected | All Tests Skipped | No Required Tests Executed>
- **Error Observed:** <None or exact redacted stderr / server log>

## Raw Runner Output (Redacted)
```text
<exact test runner output with any Bearer tokens, passwords, API keys, or cookies replaced by ***REDACTED***>
```
```
