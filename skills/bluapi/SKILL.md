---
name: bluapi
description: Discovers actual API endpoints, request/response contracts, and auth rules from source code, then generates and runs comprehensive API tests. Use when testing REST/GraphQL APIs, verifying backend endpoints, or catching API regressions.
license: MIT
metadata:
  version: "1.0.0"
  author: "bluapi"
---

# bluapi — Evidence-Based API Discovery & Testing Skill

`bluapi` discovers real API endpoints, request/response contracts, validation rules, and authentication/authorization behavior directly from backend source code, then generates and executes exhaustive API test suites with live verbose output and numbered markdown reports.

## Non-Negotiable Rules

1. **Zero Fabrication:** NEVER invent endpoints, HTTP methods, request fields, query parameters, status codes, or auth rules. Every endpoint and assertion MUST trace to actual source files you read.
2. **100% Endpoint Coverage:** Every discovered endpoint must appear in the **Endpoint Inventory Matrix** and have generated tests covering all applicable scenarios (Happy Path, Validation 400/422, Auth 401, Ownership/RBAC 403, Not Found 404).
3. **Honest Execution & Reporting:** Always run the test runner live with verbose output. If the local server fails to start, crashes, or is unreachable, report the exact error and **NEVER claim tests passed**.
4. **Safe Reporting & Git Hygiene:** Always save results to `.bluapi/reports/run test (X).md` using `N + 1` numbering, and ensure `.bluapi/` is listed in the target project's `.gitignore` before finishing.

---

## Mandatory 4-Step Lifecycle

### Step 1 — Context & Endpoint Discovery

1. **Check `bluarc` Map First:**
   - Look for `.agents/codebase-map.md` in the target project.
   - If present, read it to identify backend directories, entrypoints, route files, controllers, middleware, schemas/validators, and test configuration.
2. **Fallback Structure Scan:**
   - If `.agents/codebase-map.md` does not exist, load [`references/discovery-rules.md`](references/discovery-rules.md) and scan the backend structure efficiently for the detected stack (Express.js, Next.js API Routes, FastAPI, Laravel, Go, or GraphQL).
3. **Identify Runtime & Runner Context:**
   - Determine the server start command, base URL/port (e.g. `http://localhost:3000`, `http://127.0.0.1:8000`), environment requirements (`.env.example`, database/seed scripts), and existing test runner (`playwright`, `vitest`, or `pytest`).

### Step 2 — Contract & Auth Verification

Read the actual route definitions, controllers/handlers, validation schemas, and middleware files for every discovered endpoint. For each endpoint, record verified facts:

- **Method & Full Path:** Include router mount prefixes (e.g. `/api/v1` + `/users/:id` -> `/api/v1/users/:id`).
- **Auth & Authorization:** Public vs. protected (`Bearer` JWT, API key header, session cookie), required roles, and resource ownership checks (e.g. `record.userId === req.user.id`).
- **Request Contract:** Path params, query params, headers, content-type, required/optional body fields, and validation constraints (types, min/max, enums, regex).
- **Response Contract:** Exact status codes (`200`, `201`, `204`, `400`, `401`, `403`, `404`, `422`) and response JSON structure.

> If a contract detail is ambiguous in the route file, follow the import/call chain into the controller, service, or validator file until verified.

### Step 3 — Exhaustive API Test Generation

1. **Build the Endpoint Inventory Matrix:**
   List 100% of discovered endpoints and mark which test cases apply to each:
   - **Happy Path** (`200` / `201` / `204`)
   - **Validation Error** (`400` / `422`) — missing required fields, invalid types, boundary violations
   - **Unauthenticated** (`401`) — missing token, malformed header, invalid/expired token (for protected routes)
   - **Forbidden / Ownership** (`403`) — User B accessing/modifying User A's resource, or non-admin calling admin route
   - **Not Found** (`404`) — valid-format ID that does not exist in storage
2. **Generate Tests:**
   Load [`references/api-test-patterns.md`](references/api-test-patterns.md) and write tests matching the project's stack/runner:
   - **Node/TypeScript:** Playwright `request` (`APIRequestContext`) or Vitest (`fetch` / `supertest`)
   - **Python:** `pytest` + `httpx`
   - Obtain auth tokens dynamically by calling the actual register/login endpoint (never hardcode static expired JWTs).
   - Use unique per-run identifiers (e.g., timestamp/UUID emails) and clean up created test records when applicable.

### Step 4 — Live Execution & Numbered Reporting

1. **Display Endpoint List:**
   Before executing, print the complete list of endpoints and scenarios about to be tested.
2. **Protect Git History:**
   Check the target project's `.gitignore`. If `.bluapi/` is not already ignored, safely append `.bluapi/` to `.gitignore` so local test reports are never committed or pushed to GitHub.
3. **Ensure Server & Run with Live Verbose Output:**
   - Start or verify the target API server is listening on the expected base URL. If the server fails to start or health-check fails, stop, capture the exact stderr/logs, and record a failed/blocked report — **never fake passing results**.
   - Execute the test suite with live verbose reporting:
     - **Playwright:** `npx playwright test <test-file> --reporter=list`
     - **Vitest:** `npx vitest run <test-file> --reporter=verbose`
     - **Python:** `pytest <test-file> -v`
4. **Write Numbered Markdown Report:**
   Load [`references/report-template.md`](references/report-template.md).
   - Inspect `.bluapi/reports/` for existing files matching `run test (N).md`.
   - Determine the highest integer `N` (default `0` if none exist) and write the new report to:
     `.bluapi/reports/run test (N + 1).md` (starting at `run test (1).md`).
   - Populate every section with observed command output, exact pass/fail counts, per-endpoint results, and full error details for any failures.
