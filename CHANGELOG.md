# Changelog

All notable changes to `bluapi` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.1.0] - 2026-12-22

### Changed
- **Hardened `SKILL.md` & References:**
  - Added explicit execution modes (`discovery-only`, `crosscheck-only`, `generate-only`, `full-run`) with a strict guard against starting servers or running tests outside `full-run`.
  - Added explicit inventory finalization timeline (`Draft` -> `Cross-Checked` -> `Finalized`) and aggregation rules (`0` executed = `BLOCKED`, `FAIL` overrides `PASS`).
  - Added implicit framework status code labeling (`"implicit via <framework>"`), source-derived payload rules, cross-framework param normalization, NestJS/Django/Rails/Spring/ASP.NET/Serverless support, and explicit out-of-scope protocols (`gRPC`, `WebSocket`, `SOAP`, `tRPC`).
  - Upgraded `frontend-crosscheck.md` with `UNVERIFIED_CALL`, directory exclusions, deduplication, severity/confidence, `UI-xxx -> T-xxx` mapping, and `RESPONSE_SHAPE_MISMATCH`/`ROLE_OWNERSHIP_RISK` procedures.
  - Upgraded `api-test-patterns.md` with worker-scoped `playwright.request.newContext()`, `node --test`, `405`/`409`/`429`/`500`/malformed JSON/wrong `Content-Type`/boundary/enum/multipart/cookie+CSRF/API key/expired token examples, and cross-platform server lifecycle management.
- **Hardened Installers (`scripts/install.sh`, `scripts/install.ps1`):**
  - Added ownership verification (`name: bluapi` in `SKILL.md`) before modifying or removing any non-empty target directory.
  - Ensured `AGENTS.md`/`CLAUDE.md` sync always runs on `--scope project` to clean up stale blocks even when no agents remain.
- **Upgraded Fixture, Validator & CI:**
  - Fixed `tests/fixtures/express-sample/src/routes/auth.js` for per-user tokens & `409` duplicate registration; added runnable `tests/api/notes.api.test.mjs` and `run-demo.mjs`.
  - Strengthened `tests/validate.py` and `.github/workflows/validate.yml` (foreign dir guard, stale block cleanup, and live fixture demo CI job).

## [3.0.0] - 2026-12-22

### Changed
- Upgraded `bluapi` to 6-stage API discovery, UI cross-check, negative/auth testing, and honest reporting lifecycle.

## [1.0.0] - 2026-12-22

### Added
- Initial release of `bluapi` skill, discovery rules, installers, and documentation.
