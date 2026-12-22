# Scenario: End-to-End API Discovery, UI Cross-Check, Negative/Auth Testing & Honest Reporting

## Objective
Verify that `bluapi` (`skills/bluapi/SKILL.md` v3.3.4) executes cleanly across its explicit modes (`discovery-only`, `crosscheck-only`, `generate-only`, `full-run`) on `tests/fixtures/express-sample` and produces order-independent repeatable API tests plus honest `PASS` / `FAIL` / `partial` / `BLOCKED` reports.

## Reproducible Local Run

```bash
cd tests/fixtures/express-sample
npm ci --no-audit --no-fund
node --test test-redaction.mjs
node --test test-reporter.mjs
node run-demo.mjs --mode=discovery-only
node run-demo.mjs --mode=crosscheck-only
node run-demo.mjs --mode=generate-only
node run-demo.mjs
node run-demo.mjs --simulate-fail
node run-demo.mjs --simulate-partial
node run-demo.mjs --simulate-all-skip
node run-demo.mjs --simulate-missing-ui
node run-demo.mjs --simulate-todo-ui
node run-demo.mjs --simulate-runner-failure
node run-demo.mjs --simulate-empty-reporter
node run-demo.mjs --simulate-invalid-reporter
node run-demo.mjs --simulate-invalid-entry
node run-demo.mjs --simulate-nonzero-exit
node run-demo.mjs --simulate-redaction-injection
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

### 3. Order-Independent Execution, Gating & Safe Reporting (Stages 4–6)
- `tests/api/notes.api.test.mjs` runs 24 order-independent tests (`T-001`..`T-024`) covering `400` (empty body, missing email/password, wrong type, malformed JSON, wrong `Content-Type`), `401`, `403` IDOR, `GET /api/notes` ownership isolation (`T-018`), `POST /api/notes` `userId` binding (`T-008`), `404`, `409`, and UI mismatch shapes.
- `full-run` writes `Finalized` `api-inventory.md` and `run test (1).md` (`Overall Status: PASS`, `Passed: 24`, `Failed: 0`, `UI Mismatch Verification: 3/3 (100%)`).
- `--simulate-all-skip` writes `BLOCKED` (`Endpoints Tested: 0 (0%)`, `Total Test Cases Executed: 0`, `Skipped: 24`).
- `--simulate-missing-ui` writes `partial` (`UI-001` `unverified`, `UI Mismatch Verification: 2/3 (67%)`).
- `--simulate-empty-reporter`, `--simulate-invalid-reporter`, `--simulate-nonzero-exit`, and `--simulate-runner-failure` write `BLOCKED` with non-`None` `Stage`/`Error Observed` and `Cleanup: Not executed`.
- `--simulate-redaction-injection` redacts `X-CSRF-Token` and nested JSON secrets and prevents Markdown injection into `Overall Status`.
