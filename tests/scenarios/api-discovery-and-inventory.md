# Scenario: End-to-End API Discovery, UI Cross-Check, Negative/Auth Testing & Honest Reporting

## Objective
Verify that `bluapi` (`skills/bluapi/SKILL.md` v3.6.0) executes cleanly across its explicit modes (`discovery-only`, `crosscheck-only`, `generate-only`, `full-run`) on `tests/fixtures/express-sample`, `tests/fixtures/graphql-openapi-sample`, and `tests/fixtures/python-sample`, producing order-independent repeatable API tests plus honest `PASS` / `FAIL` / `partial` / `BLOCKED` reports.

## Reproducible Local Run

```bash
node --test tests/test-helpers.mjs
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
node run-demo.mjs --simulate-skip-ui
node run-demo.mjs --simulate-xfail-todo
node run-demo.mjs --simulate-runner-failure
node run-demo.mjs --simulate-empty-reporter
node run-demo.mjs --simulate-invalid-reporter
node run-demo.mjs --simulate-invalid-entry
node run-demo.mjs --simulate-nonzero-exit
node run-demo.mjs --simulate-duplicate
node run-demo.mjs --simulate-duplicate-cross-file
node run-demo.mjs --simulate-suite
node run-demo.mjs --simulate-suite-wrapper
node run-demo.mjs --simulate-all-skip-unmapped
node run-demo.mjs --simulate-unmapped-fail
node run-demo.mjs --simulate-cleanup-failure
node run-demo.mjs --simulate-flaky-retry
node run-demo.mjs --simulate-prod-target
node run-demo.mjs --simulate-html-injection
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
- `full-run` writes `Finalized` `api-inventory.md` and `run test (1).md` (`Overall Status: PASS`, `Required Tests Passed: 24/24`, `Passed: 24`, `Failed: 0`, `Unmapped Tests Passed: 0`, `UI Mismatch Verification: 3/3 (100%)`).
- `--simulate-all-skip` writes `BLOCKED` with `Stage: All Tests Skipped` (`Endpoints Tested: 0 (0%)`, `Total Test Cases Executed: 0`, `Skipped: 24`, `Observed (not accepted)` notes all required tests were SKIP/TODO).
- `--simulate-all-skip-unmapped` writes `BLOCKED` with `Stage: No Required Tests Executed` (`Required Tests Executed: 0/24`, `Observed (not accepted)` notes the unmapped pass).
- `--simulate-missing-ui` and `--simulate-partial` write `partial` with mapped/unmapped counts separated (`Required Tests Passed: 23/24`, `Passed: 23`, `Unmapped Tests Passed: 1`); missing UI writes `UI-001` `unverified` and `UI Mismatch Verification: 2/3 (67%)`.
- `--simulate-todo-ui` and `--simulate-skip-ui` write `partial` with distinct `SKIP (TODO)` vs `SKIP (explicit)` labels and `UI Mismatch Verification: 2/3 (67%)`.
- `--simulate-empty-reporter`, `--simulate-invalid-reporter`, `--simulate-invalid-entry`, `--simulate-duplicate`, `--simulate-nonzero-exit`, and `--simulate-runner-failure` write `BLOCKED` with non-`None` blocker-specific `Stage`/`Error Observed` and `Cleaned Records: Not executed`.
- `--simulate-suite` (a `describe` named `T-023` wrapping `T-024`) writes `partial` with `T-023` missing and never false `PASS`; `--simulate-suite-wrapper` (valid `describe` wrapper around all 24 tests) writes `PASS` with 24 executed tests.
- `--simulate-unmapped-fail` writes `FAIL` with unmapped `Expected`/`Actual` details, and `--simulate-html-injection` escapes `<br>` in inline Markdown while keeping a single `Overall Status` line.
- `--simulate-redaction-injection` redacts headers, quoted Bearer suffix, raw/escaped JSON arrays/objects/null, escaped quotes, and nested secrets and prevents Markdown injection into `Overall Status`.
