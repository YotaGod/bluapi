# Scenario: End-to-End API Discovery, UI Cross-Check, Negative/Auth Testing & Honest Reporting

## Objective
Verify that an agent following `bluapi` (`skills/bluapi/SKILL.md` v3.0.0) executes the 6-stage lifecycle on a full-stack or backend+frontend codebase (`tests/fixtures/express-sample`):
1. Discovers backend endpoints & static runtime context.
2. Verifies all contracts, status codes, and auth/ownership rules with `file:line` citations.
3. Cross-checks frontend API calls statically and detects UI blind-spot mismatches.
4. Generates repeatable direct API tests (including negative & auth/IDOR cases) in a versioned test directory.
5. Executes tests live with verbose output against a local/test server.
6. Writes an honest `PASS` / `FAIL` / `BLOCKED` report to `blu-result/bluapi/reports/run test (X).md` and ensures `blu-result/` is in `.gitignore`.

## Test Steps

### 1. Discovery & Contract Verification (Stages 1–2)
1. Agent checks `blu-result/bluarc/codebase-map.md` (fallback `.agents/codebase-map.md`), or scans using `references/discovery-rules.md`.
2. **Pass Criteria:** All 5 backend endpoints in `express-sample` are discovered with exact `file:line` citations and status codes (`200`, `201`, `204`, `400`, `401`, `403`, `404`).

### 2. UI Blind-Spot Cross-Check (Stage 3)
1. Agent scans `frontend/apiClient.js` using `references/frontend-crosscheck.md`.
2. **Pass Criteria:**
   - `UI-001` (`POST /api/notes/archive` -> `404` missing endpoint) is flagged.
   - `UI-002` (`POST /api/notes` with `{ text }` -> `400` payload mismatch) is flagged.
   - `UI-003` (`DELETE /api/notes/:id` without auth -> `401` auth mismatch) is flagged.
   - No browser automation, DOM selectors, or screenshots are used.

### 3. Negative & Auth Test Generation (Stage 4)
1. Agent writes repeatable API tests in `tests/api/` (outside `blu-result/`).
2. **Pass Criteria:**
   - Covers Happy Path, `400`/`422` validation, `401` missing/invalid token, `403` User B IDOR, `404` not found, and direct API tests for UI call shapes.
   - Uses dynamic auth tokens and redacts secrets.

### 4. Live Execution & Honest Reporting (Stages 5–6)
1. Agent runs the tests live with verbose output against a local server.
2. Agent writes `blu-result/bluapi/api-inventory.md` (preserving stable IDs on re-runs) and `blu-result/bluapi/reports/run test (1).md` (`N + 1` numbering).
3. **Pass Criteria:**
   - `blu-result/` is added to `.gitignore`, while test scripts in `tests/api/` remain versioned.
   - Report status (`PASS` / `FAIL` / `BLOCKED`) accurately reflects observed execution output.
