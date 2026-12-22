# Changelog

All notable changes to `bluapi` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.3.0] - 2026-12-22

### Changed
- **Honest Lifecycle, Coverage Metrics & Status Aggregation (`SKILL.md`, templates):**
  - Added `Fully Verified Endpoints (Contract Coverage %)` alongside `Endpoints Tested (%)`, `N/A` scope rules, `overall partial` when any endpoint is `partial`, and stable `T-xxx` ID retention policy.
  - Expanded GraphQL `errors[].extensions.code` mapping (`INTERNAL_SERVER_ERROR`, `GRAPHQL_VALIDATION_FAILED`, `BAD_REQUEST`, `CONFLICT`, `TOO_MANY_REQUESTS`).
- **Test Patterns (`api-test-patterns.md`):**
  - Marked Go router test as an explicit wiring template, made GraphQL self-contained with dynamic setup/cleanup, made Playwright `429`/`500` conditional via `test.skip`, and aligned Node built-in fragment notes with the fixture.
- **Fixture & Demo Runner (`tests/fixtures/express-sample/`):**
  - Refactored `notes.api.test.mjs` into 18 order-independent tests (`T-001`..`T-018`) with per-test setup/cleanup and ownership isolation assertions (`GET /api/notes` User B exclusion, `POST /api/notes` `userId` binding, `403` IDOR).
  - Upgraded `run-demo.mjs` to validate `--mode`, enforce non-execution in `discovery-only`/`crosscheck-only`/`generate-only`, dynamically compute per-endpoint/UI outcomes from real runner output, apply secret redaction, and support `--simulate-fail` and `--simulate-blocked`.
- **Installer, Validator & CI:**
  - Fixed `Remove-BluapiBlock` in `scripts/install.ps1` to preserve newlines around mid-file blocks.
  - Strengthened `tests/validate.py` and `.github/workflows/validate.yml` to verify version sync, test counts, all 4 modes, `PASS`, `FAIL`, and `BLOCKED` paths.

## [3.2.0] - 2026-12-22

### Changed
- Defined official `Test Status` values, `Endpoints Tested (%)`, `Raw Runner Output (Redacted)`, complete Python/PHP/Go/GraphQL examples, regular-file target guard, and hidden-file backup/restore.

## [3.1.0] - 2026-12-22

### Changed
- Added explicit execution modes, ownership guard, `frontend-crosscheck.md`, and live fixture demo CI.

## [3.0.0] - 2026-12-22

### Changed
- Upgraded `bluapi` to 6-stage API discovery, UI cross-check, negative/auth testing, and honest reporting lifecycle.

## [1.0.0] - 2026-12-22

### Added
- Initial release of `bluapi` skill, discovery rules, installers, and documentation.
