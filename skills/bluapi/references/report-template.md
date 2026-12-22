# API Test Report Template

Save every execution report to:

```text
blu-result/bluapi/reports/run test (X).md
```

**Numbering & Aggregation Rules:**
1. Inspect `blu-result/bluapi/reports/` for existing `run test (<N>).md` files and write `run test (<N + 1>).md` (starting at `1`).
2. **Aggregation:**
   - `0` tests executed = `BLOCKED`
   - Server or runner startup failure = `BLOCKED`
   - Any `FAIL` overrides `PASS` (Overall Status = `FAIL`)
   - An endpoint is `PASS` only if **all** applicable test cases pass; skipped cases MUST be reported explicitly.
3. **Redaction:** Replace tokens, passwords, API keys, and cookies with `***REDACTED***`.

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
- **Test Runner:** <Playwright | Vitest | Jest | pytest | PHPUnit | go test | Node test>
- **New Test Dependencies Added:** <None | list>
- **Test Script Location:** `<tests/api/...>`
- **Command Executed:** `<exact command run>`
- **Overall Status:** <PASS | FAIL | BLOCKED>

## Endpoint & UI Cross-Check Summary
- **Total Endpoints in Scope:** <count>
- **Endpoints Tested:** <count> (<percentage>%)
- **UI Blind-Spot Mismatches Detected:** <count>
- **Total Test Cases Executed:** <count>
- **Passed:** <count>
- **Failed:** <count>
- **Skipped:** <count>

## Per-Endpoint Results Matrix

| ID | Method | Path | Auth | Happy | 400/422 | 401 | 403 | 404 | Other | Status | Notes |
|----|--------|------|------|-------|---------|-----|-----|-----|-------|--------|-------|
| `EP-001` | `POST` | `/api/auth/register` | Public | PASS | PASS | N/A | N/A | N/A | — | `PASS` | — |
| `EP-005` | `DELETE` | `/api/notes/:id` | Bearer | PASS | N/A | PASS | FAIL | PASS | — | `FAIL` | Returned 200 instead of 403 |

## UI Blind-Spot Mismatch Results (`UI-xxx -> T-xxx`)

| Mismatch ID | Mapped Test ID | Frontend Call Site | Expected Risk | Direct API Test Outcome |
|---|---|---|---|---|
| `UI-001` | `T-007` | `frontend/apiClient.js:13` | `404` | `PASS` (Confirmed `404 Not Found`) |

## Failure & Error Details

### <Test Case Name>
- **Endpoint:** `<METHOD> <PATH>`
- **Expected:** <expected status code / response contract>
- **Actual:** <observed status code / redacted response body>
- **Source Reference:** `<path/to/route_or_controller>:<line>`
- **Raw Output (Redacted):**
  ```text
  <exact redacted error output from test runner>
  ```

## Data Cleanup Status
- **Cleaned Records:** <summary>
- **Uncleaned Records (if any):** <list or "None">

## Server / Environment Blockers (When Status is BLOCKED)
- **Stage:** <Server Startup | Health-Check Timeout | Port In Use | Runner Missing>
- **Error Observed:**
  ```text
  <exact stderr / server log>
  ```
```
