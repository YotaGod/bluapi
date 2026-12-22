# Changelog

All notable changes to `bluapi` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.0.0] - 2026-12-22

### Changed
- **Upgraded `bluapi` to 6-Stage API Discovery, UI Cross-Check & Testing Lifecycle:**
  - `skills/bluapi/SKILL.md`: Added Stage 3 (static UI blind-spot cross-check), Stage 4 (negative/auth/IDOR test generation into versioned `tests/api/`), Stage 5 (live server & verbose runner execution), and Stage 6 (honest `PASS`/`FAIL`/`BLOCKED` reporting to `blu-result/bluapi/reports/run test (X).md`).
  - Added **Relationship to `blupaw`** and strict boundaries (no browser automation, selectors, screenshots, or deep audits).
  - Added stable endpoint ID preservation, optional prefix/module scope, anti-production guard, and secret redaction rules.
  - Restored and enhanced `references/api-test-patterns.md` and `references/report-template.md`, and added `references/frontend-crosscheck.md`.
  - Updated `blu-result/bluapi/api-inventory.md` template to include frontend call mismatches and test status.
- **Installer & CI Fixes (`scripts/install.sh`, `scripts/install.ps1`):**
  - Fixed single-backtick formatting in `install.ps1` and `", "` separator in `install.sh`.
  - Rebuilt `AGENTS.md` / `CLAUDE.md` blocks dynamically from actually installed agents across install, upgrade, and uninstall, preserving file permissions, encoding, and user content.
  - Added backup/restore rollback on upgrade failures.
  - Updated `tests/validate.py`, `tests/fixtures/express-sample/frontend/apiClient.js`, and `.github/workflows/validate.yml`.

## [1.0.0] - 2026-12-22

### Added
- Initial release of `bluapi` skill, discovery rules, installers, and documentation.
