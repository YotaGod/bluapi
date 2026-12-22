# Scenario: End-to-End API Discovery, UI Cross-Check, Negative/Auth Testing & Honest Reporting

## Objective
Verify that `bluapi` (`skills/bluapi/SKILL.md` v3.1.0) executes cleanly across its explicit modes (`discovery-only`, `crosscheck-only`, `generate-only`, `full-run`) on `tests/fixtures/express-sample` and produces repeatable API tests plus an honest `blu-result/bluapi/reports/run test (1).md` report.

## Reproducible Local Run

```bash
cd tests/fixtures/express-sample
npm install --no-audit --no-fund
node run-demo.mjs
```

## Verification Steps

### 1. Mode & Boundary Checks
- In `discovery-only`, `crosscheck-only`, and `generate-only`, the server is **never** started and tests are **never** executed.
- In `full-run`, Stages 1–6 execute in order and `blu-result/bluapi/api-inventory.md` transitions `Draft` -> `Cross-Checked` -> `Finalized`.

### 2. Discovery & UI Blind-Spot Cross-Check (Stages 1–3)
- Backend routes in `src/app.js`, `src/routes/auth.js`, and `src/routes/notes.js` match `tests/fixtures/express-sample/expected-inventory.md` with exact `file:line` citations.
- Static scan of `frontend/apiClient.js` detects `UI-001` (`404`), `UI-002` (`400`), and `UI-003` (`401`) without launching a browser.

### 3. Live Negative & Auth Execution + Honest Report (Stages 4–6)
- `tests/api/notes.api.test.mjs` dynamically registers User A and User B with unique tokens and executes 6 tests (`T-001`..`T-006`) covering `400`, `401`, `403` IDOR, `404`, and UI mismatch shapes.
- `run-demo.mjs` starts `src/app.js`, runs `node --test`, stops the server cleanly, and writes `blu-result/bluapi/reports/run test (1).md` with `Overall Status: PASS`, `Passed: 6`, `Failed: 0`.
