# Changelog

All notable changes to `bluapi` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.2.0] - 2026-12-22

### Changed
- **Coverage Definitions, Full Patterns & Honest Evidence:**
  - Defined official `Test Status` values (`PASS`, `FAIL`, `BLOCKED`, `unverified`, `partial`, `N/A`), `Endpoints Tested (%)` formula, `applicable` rule, `partial` vs `PASS`, `skipped` aggregation, and GraphQL `errors[].extensions.code` mapping in `SKILL.md`, `api-inventory-template.md`, and `report-template.md`.
  - Added `## Raw Runner Output (Redacted)` to `report-template.md`.
  - Completed self-contained Python `pytest` + `httpx` (with `client` and `csrf_cookie` fixtures), PHP/Pest, Go, and GraphQL patterns in `api-test-patterns.md`, and split Playwright `405`/`409`/`429`/`500` checks into separate tests.
- **Installer Hardening (`scripts/install.sh`, `scripts/install.ps1`):**
  - Rejected non-directory target paths (e.g. regular files) before staging/swap or uninstall.
  - Preserved leading newlines in user content on block removal and included hidden files during backup/restore in `install.ps1`.
- **Fixture, Validator & CI:**
  - Expanded `tests/fixtures/express-sample/tests/api/notes.api.test.mjs` to 17 tests covering all 5 endpoints (`T-001`..`T-017`), removed unread `JWT_SECRET` from `expected-inventory.md`, and upgraded `run-demo.mjs` to write full reports, `Draft`/`Cross-Checked`/`Finalized` inventories, `discovery-only`, and `--simulate-blocked`.
  - Strengthened `tests/validate.py` (`Test Status` enum, `T-xxx` cross-check, env var source check, mode consistency, `CHANGELOG.md` scan) and `.github/workflows/validate.yml` (`npm ci`, Windows demo, `BLOCKED` path, regular-file target guard, Windows remote mode).

## [3.1.0] - 2026-12-22

### Changed
- Added explicit execution modes, ownership guard, `frontend-crosscheck.md`, and live fixture demo CI.

## [3.0.0] - 2026-12-22

### Changed
- Upgraded `bluapi` to 6-stage API discovery, UI cross-check, negative/auth testing, and honest reporting lifecycle.

## [1.0.0] - 2026-12-22

### Added
- Initial release of `bluapi` skill, discovery rules, installers, and documentation.
