# Changelog

All notable changes to `bluapi` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] - 2026-12-22

### Changed
- **Refactored `bluapi` to API-only (Discovery & Contract Mapping):**
  - Updated `skills/bluapi/SKILL.md` to a 3-stage lifecycle (`Discovery` -> `Contract Verification` -> `Inventory & Handoff`), outputting `.bluapi/api-inventory.md` with `file:line` citations and `"unverified"` markers.
  - Added strict scope boundaries excluding test generation, live test/server execution, numbered test reports, and security/performance audits.
  - Added Handoff section for downstream testing and audit skills.
  - Replaced `references/report-template.md` with `references/api-inventory-template.md` and moved testing pattern/report docs outside the skill to `docs/testing-handoff/`.
  - Updated `tests/scenarios/api-discovery-and-inventory.md` to verify discovery and contract inventory without test execution.
- **Hardened Installers & Distribution (`scripts/install.sh`, `scripts/install.ps1`):**
  - Implemented atomic staging in a temporary directory with `SKILL.md` verification before writing to target directories.
  - Checked existing installations by `<target>/SKILL.md` presence rather than directory existence.
  - Added `opencode` and `universal` (`.agents/skills`) agent targets, plus `--target` / `-Target` for custom directories.
  - Scoped `AGENTS.md` and `CLAUDE.md` updates strictly to selected agents and installed paths.
  - Added `--uninstall` / `-Uninstall` mode and clean `--upgrade` / `-Upgrade` stale-file removal.
  - Updated `README.md` with Requirements, Supported Agents, Private Repository note, Uninstall, and Troubleshooting.

### Added
- `tests/fixtures/express-sample/` and `tests/fixtures/express-sample/expected-inventory.md` for static discovery/contract verification.
- `tests/validate.py` and `.github/workflows/validate.yml` for frontmatter, link, stale-reference, `shellcheck`, `PSScriptAnalyzer`, and cross-platform installer smoke testing.

## [1.0.0] - 2026-12-22

### Added
- Initial release of `bluapi` skill, discovery rules, installers, and documentation.
