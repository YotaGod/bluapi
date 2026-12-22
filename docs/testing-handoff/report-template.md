# API Test Report Template

Save every execution report to:

```text
blu-result/bluapi/reports/run test (X).md
```

**Numbering Rule:**
1. Ensure `blu-result/` exists at the target project root (create it if missing) and inspect `blu-result/bluapi/reports/` for files matching `run test (<N>).md`.
2. Find the highest integer `N` (use `0` if the folder is empty or does not exist).
3. Write the new report as `run test (<N + 1>).md` (starting at `run test (1).md`).

---

## Report Structure

```markdown
# bluapi Test Run Report — Run #<X>

## Metadata
- **Run Number:** <X>
- **Timestamp:** <YYYY-MM-DD HH:MM:SS TZ>
- **Target Project:** <project name / path>
- **Framework Detected:** <Express.js | Next.js | FastAPI | Laravel | Go | GraphQL>
- **Base URL:** <http://127.0.0.1:PORT>
- **Test Runner:** <Playwright | Vitest | pytest>
- **Command Executed:** `<exact command run>`
- **Overall Status:** <PASSED | FAILED | BLOCKED>

## Endpoint Coverage Summary
- **Total Endpoints Discovered:** <count>
- **Endpoints Tested:** <count> (<percentage>%)
- **Total Test Cases Executed:** <count>
- **Passed:** <count>
- **Failed:** <count>
- **Skipped:** <count>

## Endpoint Results Matrix

| # | Method | Path | Auth | Happy Path | 400/422 | 401 | 403 | 404 | Result | Notes |
|---|--------|------|------|------------|---------|-----|-----|-----|--------|-------|
| 1 | POST | `/api/auth/register` | Public | PASS | PASS | N/A | N/A | N/A | PASS | — |
| 2 | GET | `/api/items/:id` | Bearer | PASS | N/A | PASS | PASS | PASS | PASS | — |
| 3 | DELETE | `/api/items/:id` | Bearer | PASS | N/A | PASS | FAIL | PASS | FAIL | Returned 200 instead of 403 |

> Use `N/A` only when a scenario does not apply to that endpoint's verified contract (e.g. `401`/`403` on public endpoints, `404` on collection `GET /api/items`).

## Failure & Error Details

### <Test Case Name>
- **Endpoint:** `<METHOD> <PATH>`
- **Expected:** <expected status code / response contract>
- **Actual:** <observed status code / response body>
- **Source Reference:** `<path/to/route_or_controller>:<line>`
- **Raw Output:**
  ```text
  <exact error output from test runner>
  ```

## Environment / Server Blockers (If Status is BLOCKED)
- **Stage:** <Server Startup | Database Migration | Dependency Install>
- **Error Observed:**
  ```text
  <exact stderr / command output>
  ```
- **Next Action Needed:** <what must be fixed before tests can run>
```
