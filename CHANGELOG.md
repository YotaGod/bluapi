# Changelog

All notable changes to `bluapi` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-22

### Added
- `skills/bluapi/SKILL.md`: 4-step evidence-based API discovery, contract verification, exhaustive test generation, and live execution lifecycle.
- `skills/bluapi/references/discovery-rules.md`: Endpoint and contract discovery rules for Express.js, Next.js API Routes, FastAPI, Laravel, Go, and GraphQL, plus `.agents/codebase-map.md` (`bluarc`) integration.
- `skills/bluapi/references/api-test-patterns.md`: Ready-to-use API test templates for Playwright `APIRequestContext`, Vitest, and `pytest` + `httpx` with dynamic auth token acquisition and negative test matrices (400/422, 401, 403, 404).
- `skills/bluapi/references/report-template.md`: Standard `.bluapi/reports/run test (X).md` template with `N + 1` numbering.
- `scripts/install.sh` and `scripts/install.ps1`: Cross-platform installers supporting `--scope`, `--agent`, `--dry-run`, `--upgrade`, and `--help`.
- `tests/scenarios/api-discovery-and-test.md`: End-to-end verification scenario for discovery, test generation, live execution, and numbered reporting.
