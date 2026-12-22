# Scenario: End-to-End API Discovery, UI Cross-Check, Negative/Auth Testing & Honest Reporting

## Objective
Verify that `bluapi` (`skills/bluapi/SKILL.md` v3.3.2) executes cleanly across its explicit modes (`discovery-only`, `crosscheck-only`, `generate-only`, `full-run`) on `tests/fixtures/express-sample` and produces order-independent repeatable API tests plus honest `PASS` / `FAIL` / `partial` / `BLOCKED` reports.

## Reproducible Local Run

```bash
cd tests/fixtures/express-sample
npm ci --no-audit --no-fund
node run-demo.mjs --mode=discovery-only
node run-demo.mjs --mode=crosscheck-only
node run-demo.mjs --mode=generate-only
node run-demo.mjs
node run-demo.mjs --simulate-fail
node run-demo.mjs --simulate-blocked
```

## Verification Steps

### 1. Non-Execution Modes (`discovery-only`, `crosscheck-only`, `generate-only`)
- Server is **never** started and `blu-result/bluapi/reports/` is **never** created.
- `discovery-only` writes `Draft` inventory without `Frontend API Call Cross-Check` or `PASS` statuses.
- `crosscheck-only` and `generate-only` write `Cross-Checked` inventory with `Test Status: unverified`.

### 2. Discovery & UI Blind-Spot Cross-Check (Stages 1–3)
- Backend routes in `src/app.js`, `src/routes/auth.js`, and `src/routes/notes.js` match `tests/fixtures/express-sample/expected-inventory.md` with exact `file:line` citations.
- Static scan of `frontend/apiClient.js` detects `UI-001` (`404`), `UI-002` (`400`), and `UI-003` (`401`) without launching a browser.

### 3. Order-Independent Negative, Auth & Ownership Execution (Stages 4–6)
- `tests/api/notes.api.test.mjs` runs 20 order-independent tests (`T-001`..`T-020`) covering `400` (missing field, wrong type, malformed JSON), `401`, `403` IDOR, `GET /api/notes` ownership isolation (`T-018`), `POST /api/notes` `userId` binding (`T-008`), `404`, `409`, and UI mismatch shapes.
- `full-run` writes `Finalized` `api-inventory.md` and `run test (1).md` (`Overall Status: PASS`, `Passed: 20`, `Failed: 0`).
- `--simulate-fail` writes `FAIL` in both `api-inventory.md` (`EP-005`) and `run test (2).md` (`Overall Status: FAIL`).
- `--simulate-blocked` writes `BLOCKED` in both `api-inventory.md` and `run test (3).md` (`Command Executed: Not executed`, `Endpoints Tested: 0 (0%)`).
