# API Test Report Template

Save every execution report to:

```text
blu-result/bluapi/reports/run test (X).md
```

**Numbering, Coverage & Aggregation Rules:**
1. Inspect `blu-result/bluapi/reports/` for existing `run test (<N>).md` files and write `run test (<N + 1>).md` (starting at `1`).
2. **Coverage Metrics:**
   - **Endpoints Tested (%):** `(endpoints with >= 1 executed test case / total endpoints in scope) * 100`.
   - **Fully Verified Endpoints (%):** `(endpoints with Test Status == PASS / total endpoints in scope) * 100`.
3. **Overall Status Aggregation:**
   - `0` tests executed or server/runner startup failure -> `BLOCKED`
   - Any executed test case failed -> `FAIL`
   - `0` failures, but >= 1 applicable test case skipped OR >= 1 endpoint is `partial` -> `partial`
   - All applicable test cases executed and passed (`0` failed, `0` skipped, `0` `partial` endpoints) -> `PASS`
4. **GraphQL Error Code Mapping (on HTTP `200`):**
   - `UNAUTHENTICATED` -> `401`
   - `FORBIDDEN` -> `403`
   - `BAD_USER_INPUT` / `GRAPHQL_VALIDATION_FAILED` / `BAD_REQUEST` -> `400/422`
   - `NOT_FOUND` -> `404`
   - `CONFLICT` -> `409`
   - `TOO_MANY_REQUESTS` -> `429`
   - `INTERNAL_SERVER_ERROR` -> `500`
5. **Redaction Rule:** Replace tokens, passwords, API keys, and cookies with `***REDACTED***` in all sections including `Raw Runner Output (Redacted)`.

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
- **UI Blind-Spot Mismatches Detected:** <count>
- **Total Test Cases Executed:** <count>
- **Passed:** <count>
- **Failed:** <count>
- **Skipped:** <count>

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
- **Stage:** <None | Server Startup | Health-Check Timeout | Port In Use | Runner Missing>
- **Error Observed:** <None or exact redacted stderr / server log>

## Raw Runner Output (Redacted)
```text
<exact test runner output with any Bearer tokens, passwords, API keys, or cookies replaced by ***REDACTED***>
```
```
