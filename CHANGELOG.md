# Changelog

All notable changes to `bluapi` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.7.0] - 2026-12-23

### Added
- **Non-Node Python 3 Parity CLI (`skills/bluapi/scripts/bluapi_cli.py`):** Zero-dependency Python 3 equivalent for `safety-preflight`, `redact`, `validate-artifacts`, and `generate` in Python/Go/Rust/PHP/Java/.NET/Ruby environments without Node.js.
- **Stdio MCP Server (`skills/bluapi/scripts/mcp_server.mjs`):** Exposes `bluapi_safety_preflight`, `bluapi_redact`, `bluapi_validate_artifacts`, and `bluapi_generate_report` to MCP IDEs.
- **Zero-CLI Prompts (`skills/bluapi/references/zero-cli-prompt.md`, `docs/copy-paste-prompt.md`):** Copy-paste protocol for Lovable, Bolt.new, v0, Replit, ChatGPT, and Claude Web.
- **Dart, Deno, Elixir & `gemini`/`every` Installer Presets:** Added `parseDartTestJson`, Deno/ExUnit JUnit XML mapping, Convex/Firebase test patterns, `--agent gemini` (`GEMINI.md`) + `--agent every`, and synced `.cursor/rules/bluapi.mdc`, `.windsurfrules`, `.clinerules`, and `GEMINI.md` in `scripts/install.*`.

### Changed
- Updated `SKILL.md` (`v3.7.0`), `README.md`, `scripts/README.md`, `tests/validate.py`, `tests/test-helpers.mjs`, and `.github/workflows/validate.yml` with multi-runtime helper fallback, MCP server handshake test, Dart JSON parser tests, and expanded IDE rule smoke checks.

## [3.6.0] - 2026-12-23

### Added
- **Universal Vibe-Coder Tool Presets (`scripts/install.sh`, `scripts/install.ps1`):** Added `--agent` / `-Agent` presets for `cursor` (`.cursor/skills/bluapi`), `windsurf` (`.windsurf/skills/bluapi`), `copilot` (`.github/skills/bluapi` + `.github/copilot-instructions.md` sync), and `cline` (`.cline/skills/bluapi`), with dynamic multi-agent `AGENTS.md` / `CLAUDE.md` / `.github/copilot-instructions.md` sync and clean uninstall.
- **Multi-Language Test Runner Parsers (`skills/bluapi/scripts/runner-results.mjs`):**
  - Added `.NET` TRX XML (`parseDotnetTrx`), `Rust` `cargo test` text + libtest JSON (`parseCargoTest`), and `Ruby` RSpec JSON (`parseRSpecJson`) normalizers, plus generalized `extractTestId()` for Rust (`tests::test_T_001_...`) and .NET/Java (`Namespace.T_001_...`).
- **One-Command Report & Inventory Generator CLI (`skills/bluapi/scripts/render-report.mjs`):** Added `--generate --config <run.json> --runner-output <file> --framework <name>` pipeline that runs target safety preflight, normalizes any language's runner output, aggregates status/regression delta, renders `api-inventory.md` + `run test (N+1).md`, and runs `validateArtifacts()`.
- **Python E2E Fixture (`tests/fixtures/python-sample/`):** Added a live Python HTTP server (`server.py`) and `unittest` JUnit XML runner (`test_api.py`, `run_fixture.py`) proving end-to-end non-Node backend verification via `render-report.mjs --generate`.

### Changed
- **Expanded Vibe-Coder & Language Discovery Rules (`SKILL.md`, `discovery-rules.md`, `frontend-crosscheck.md`, `api-test-patterns.md`):** Brought `tRPC` (`POST /trpc/*`), Next.js Server Actions (`'use server'`), Supabase Edge Functions & Postgres RLS migrations, Firebase/Convex, SvelteKit, Nuxt, Remix, Astro, SSE/AI streaming routes, Python Flask, Rust (`Axum`/`Actix-web`), Ruby (`Rails`/`RSpec`), Java/Kotlin (`Spring`/`Ktor`), and C#/.NET Minimal APIs into scope with runnable snippets and reporter commands.
- **Requirements Clarity (`README.md`):** Documented Node.js `>=20` explicitly for the deterministic skill helpers alongside supported IDEs/tools (including exported Bolt/Lovable/v0/Replit projects).

## [3.5.0] - 2026-12-23

### Added
- **Reusable Skill Reporter & Renderer (`skills/bluapi/scripts/`):**
  - `node-json-reporter.mjs`: Official zero-dependency Node `--test` reporter distributed directly with the skill (`tests/fixtures/express-sample/json-reporter.mjs` now re-exports it without duplication).
  - `render-report.mjs`: Shared Markdown renderer (`renderInventory`, `renderReport`, `nextReportInfo`, `computeRegressionDelta`, `safeFence`, `safeInline`) eliminating 400+ lines of duplicate template formatting in fixtures and agent runs.
- **GraphQL + OpenAPI E2E Fixture (`tests/fixtures/graphql-openapi-sample/`):** Added a zero-dependency live GraphQL + OpenAPI + rate-limit (`429`) fixture verified end-to-end via `node-json-reporter.mjs`, `aggregateReport`, `renderInventory`, `renderReport`, and `validateArtifacts`.

### Changed
- **`.env` Safety Preflight (`skills/bluapi/scripts/safety-preflight.mjs`):** `checkTargetSafety()` now inspects `.env`, `.env.local`, `.env.development`, `.env.staging`, and `.env.test` for `NODE_ENV=production` or remote `DATABASE_URL` hosts in addition to `process.env` and `.env.production`.
- **Portability & Scale Guidance (`SKILL.md`, `scripts/README.md`, `discovery-rules.md`, `api-test-patterns.md`):**
  - Clarified `<installed-skill>/scripts/...` usage vs keeping generated project tests in `tests/api/` self-contained for CI/team portability.
  - Added large-backend (`>30` endpoints) module batching guidance in `SKILL.md` and `discovery-rules.md`.
  - Fixed duplicate `## 5.` heading numbering, added a complete Vitest + `supertest` snippet, and aligned `assertNoSensitiveFields` in `api-test-patterns.md`; removed unused `assertNoPasswordLeak` in `express-sample`.
- **Installers & CI (`scripts/install.*`, `tests/validate.py`, `.github/workflows/validate.yml`):** Updated `FILES`/`$Files` to install `node-json-reporter.mjs` and `render-report.mjs`, added duplicate-heading checks, `.env` preflight unit tests, and live GraphQL + OpenAPI fixture CI validation.

## [3.4.0] - 2026-12-23

### Added
- **Deterministic Skill Helpers (`skills/bluapi/scripts/`):**
  - `redact.mjs`: Single source of truth for secret redaction (auth headers, cookies, raw/escaped/single-quoted/dotted/spaced JSON, URL credentials, JWTs, AWS/OpenAI/GitHub/Google keys, PEM private keys).
  - `runner-results.mjs`: Normalizes Node JSON envelope, Playwright JSON, Jest/Vitest JSON, pytest/PHPUnit JUnit XML, and `go test -json`; drops suite/parent containers, normalizes `skip`/`todo`/`xfail`/`xpass`/`incomplete`/`flaky`, separates unmapped tests, and rejects duplicate `T-xxx`.
  - `aggregate-report.mjs`: Enforces status precedence (`BLOCKED` > `FAIL` > `partial` > `PASS`), flaky retry non-`PASS`, cleanup failure non-`PASS`, and `Observed (not accepted)` invalidation notes.
  - `validate-artifacts.mjs`: CLI & library validator checking inventory-to-report consistency, counts, preflight, cleanup, and required sections.
  - `safety-preflight.mjs`: Target base URL and production indicator guard (loopback/private allowed by default; blocks public targets or `NODE_ENV=production` / `.env.production` / remote DB URLs without explicit opt-in).
- **Unit & Integration Tests (`tests/test-helpers.mjs`):** Added 10 unit tests covering all 5 helper modules across frameworks and safety edge cases.

### Changed
- **Skill, Templates & Installers (`SKILL.md`, `references/`, `scripts/install.*`):**
  - Added Target Safety Preflight, Regression Delta, Flaky Tests, Cleanup Verification, OpenAPI/Swagger contract diff, and per-operation GraphQL inventory/reporting rules.
  - Updated `install.sh` and `install.ps1` `FILES` lists to distribute `skills/bluapi/scripts/*` alongside `SKILL.md` and `references/*`.
  - Integrated `skills/bluapi/scripts/*` into `tests/fixtures/express-sample/run-demo.mjs` and `redact.mjs` with new simulations (`--simulate-xfail-todo`, `--simulate-duplicate-cross-file`, `--simulate-cleanup-failure`, `--simulate-flaky-retry`, `--simulate-prod-target`).

## [3.3.5] - 2026-12-23

### Changed
- **Suite/Describe False-PASS Prevention (`json-reporter.mjs`, `run-demo.mjs`, `test-reporter.mjs`):**
  - Filtered Node suite events (`event.data.details.type === 'suite'`) in `json-reporter.mjs` and defensively ignored `kind === 'suite'` entries in `run-demo.mjs`; a suite named `T-xxx` can never satisfy a required test ID, and valid `describe` wrappers no longer trip the excess-results guard.
  - Added reporter unit tests for suite-name spoofing and wrapper `describe`, plus `--simulate-suite` and `--simulate-suite-wrapper` end-to-end CI scenarios.
- **Escaped JSON, Quote & Key Redaction (`redact.mjs`, `test-redaction.mjs`):**
  - Replaced the non-greedy escaped-JSON regex with quote/escape-aware scanners covering escaped arrays, objects, `null`, escaped quotes, and nested escaped secrets.
  - Redacted quoted `Bearer`/`Basic` suffixes and single-quoted JSON plus dotted/spaced sensitive keys (`auth.token`, `api key`) without false positives on `author`.
  - Expanded `--simulate-redaction-injection` with escaped JSON non-scalars and quoted Bearer suffix secrets.
- **Test Naming Contract & Metrics Honesty (`SKILL.md`, `api-test-patterns.md`, `report-template.md`, `run-demo.mjs`):**
  - Mandated `T-xxx` test-name prefixes (or documented framework-equivalent mapping for pytest/PHPUnit/Go) and updated every example in `api-test-patterns.md`; `validate.py` enforces the naming contract.
  - Split report summary into `Required Tests Executed`, `Required Tests Passed`, mapped `Passed`/`Failed`, and `Unmapped Tests Passed/Failed/Skipped`.
  - Made `0` required executed tests (even with unmapped PASS) and all-skip cases `BLOCKED` with stage-specific blockers (`All Tests Skipped`, `No Required Tests Executed`), distinguished explicit `SKIP` from `TODO`/missing tests, made `Observed (not accepted)` blocker-specific, escaped `<`/`>`/`&` in inline rendering, and derived `Unverified Static Contract Items` from contract data.
- **CI & Documentation:**
  - Added CI scenarios for suite spoof/wrapper, explicit skip, all-skip + unmapped pass, duplicate `T-xxx`, unmapped FAIL details, HTML injection, and expanded redaction payloads; synchronized scenario, templates, validator, and changelog.

### Fixed
- **Cross-Platform CI (`scripts/install.sh`, `scripts/install.ps1`, `run-demo.mjs`):**
  - Removed ShellCheck SC2016/SC2015 findings in `scripts/install.sh` by using escaped backticks in double-quoted strings and explicit fallback logic for script path resolution.
  - Resolved PSScriptAnalyzer warnings in `scripts/install.ps1`: added `SupportsShouldProcess` to `Remove-BluapiBlock`, replaced the empty TLS catch with `Write-Verbose`, and renamed helper functions to singular nouns.
  - Normalized fixture test-file line endings to LF in simulated copies so `--simulate-suite` works when the Windows checkout has CRLF line endings.

## [3.3.4] - 2026-12-22

### Changed
- **TODO Semantics & Runner Failure Report Consistency (`json-reporter.mjs`, `run-demo.mjs`, templates):**
  - Mapped `event.data.todo` in `json-reporter.mjs` to `SKIP` (with `todo` and `skip` audit flags) and rejected/normalized `todo: true` entries in `run-demo.mjs` so `TODO` tests never satisfy `requiredTestIds`, `UI-xxx` gating, cleanup, or `PASS`.
  - Computed `uiVerifiedCount` as `0` whenever `runnerFailed || executedCount === 0`, set verified executed/passed/failed counts to `0` on `BLOCKED`, and added `Observed (not accepted)` for invalidated runner outputs.
  - Added detection for duplicate `T-xxx` IDs, excess results beyond expected tests, mid-stream invalid reporter entries, and `expected`/`actual`/`message` reporting on unmapped `FAIL` tests.
- **Expanded Non-Scalar & Header Redaction (`redact.mjs`, `test-redaction.mjs`):**
  - Added balanced JSON array/object/null value redaction under sensitive keys (keeping JSON valid), fixed quoted header values (`X-Token: abc"def`), added `session`/`csrf` headers (`X-Session-Id`) and word-safe `auth`/`accessKey`/`private_key` patterns without false positives on `author`.
- **Metric Definitions & CI (`api-inventory-template.md`, `report-template.md`, `validate.py`, CI):**
  - Clarified `Unverified Static Contract Items` vs. `Non-PASS Endpoints`, updated `BLOCKED` and `partial` template rules, and added CI tests for `test.todo`, mid-stream invalid reporter entry, `--simulate-fail`, `--simulate-partial`, and `--simulate-blocked`.

## [3.3.3] - 2026-12-22

### Changed
- **Skip Semantics, UI Gating & Reporter Hardening (`run-demo.mjs`, `SKILL.md`, `report-template.md`):**
  - Defined executed tests strictly as `PASS | FAIL` (`SKIP` excluded); `0` executed tests yields `BLOCKED` even when `skipped > 0`.
  - Added `requiredTestIds` gating covering both `ENDPOINTS[].testIds` and `UI_MISMATCHES[].testId`, plus separate `UI Mismatch Verification (x/y)` metric.
  - Added strict reporter schema validation (`Array.isArray(results)`, `results.length > 0`, valid `name`/`status`) and non-zero exit code handling (`Stage: No Tests Collected` / `Runner Failure`, `Cleanup: Not executed`).
  - Added safe Markdown rendering (`safeFence` dynamic backtick length & `safeInline` escaping) to prevent Markdown injection via `Expected`, `Actual`, `message`, `blockerError`, or unmapped test names.
- **Expanded Redaction (`redact.mjs`, `test-redaction.mjs`):**
  - Broadened case-insensitive header/JSON/query/form redaction (`X-Auth-Token`, `X-CSRF-Token`, `Proxy-Authorization`, `csrf_token`, `csrfToken`, `client_secret`, `api-key`, `passwd`, `session`, non-string & escaped/nested JSON, and URL credentials with `@` in passwords).
- **Fixture Coverage & CI:**
  - Added `T-021`..`T-024` (`EP-001` empty/missing email/missing password; `EP-004` `Content-Type: text/plain`), bringing the fixture suite to 24 order-independent tests.
  - Updated `report-template.md` (`Runner Failure`, `No Tests Collected`), `tests/scenarios/api-discovery-and-inventory.md`, `tests/validate.py`, and CI steps for all-skip, missing UI `T-012`, empty/invalid reporter, non-zero exit, redaction end-to-end, and Markdown injection.

## [3.3.2] - 2026-12-22

### Changed
- **Status Aggregation & Runner Failure Resilience (`run-demo.mjs`):**
  - Computed `epStatuses` before `overallStatus` so `PASS` is emitted ONLY when `Fully Verified Endpoints` is `100%`, `0` skipped, and `0` unmapped tests (`partial` otherwise).
  - Wrapped `spawnSync` and JSON reporter parsing with error/size/validity checks; runner or reporter failures write an honest `BLOCKED` report and inventory with `Stage: Runner Failure` and redacted `Error Observed`.
  - Added `--simulate-partial` and `--simulate-runner-failure` paths, complete `Endpoint Contract Details` for `EP-003`..`EP-005`, and honest `Command Executed` formatting.
- **Comprehensive Redaction (`redact.mjs`, `test-redaction.mjs`):**
  - Expanded `redactSecrets()` to cover `Authorization: Basic`, `Bearer` with `@`, JSON keys (`apiKey`, `api_key`, `secret`, `token`, `access_token`, `refresh_token`, `password`), JSON headers (`authorization`, `cookie`, `set-cookie`, `x-api-key`), query/form secrets, and URL credentials (`https://user:pass@host`).
  - Applied `redactSecrets()` to `Expected`, `Actual`, `blockerError`, and `Raw Runner Output`.
- **Fixture Coverage & Validator (`notes.api.test.mjs`, `validate.py`, CI):**
  - Added `T-019` (wrong type `title: 123` -> `400`) and `T-020` (malformed JSON -> `400`), bringing the fixture suite to 20 order-independent tests.
  - Updated `api-test-patterns.md` (`20-case suite`), `validate.py` (`v3.3.2`), and CI tests for `partial` aggregation, missing/broken reporter, and structured field redaction.

## [3.3.1] - 2026-12-22

### Changed
- **Deterministic Runner Parser & Report Accuracy (`tests/fixtures/express-sample/`):**
  - Added `json-reporter.mjs` (`node --test --test-reporter=spec` + structured JSON event stream) so per-test `PASS`/`FAIL`/`SKIP` and `expected`/`actual` values parse identically across Node 22 and Node 26.
  - Moved `T-018` (`GET /api/notes` User B `200` isolation) from the `403` column to `Other` (`200 isolation: PASS`).
  - Replaced hardcoded `Failure & Error Details` with per-test `{ endpoint, expected, actual, source }` metadata and honest simulated script location for `--simulate-fail`.
  - Asserted `204` on `DELETE` cleanup in `notes.api.test.mjs`, tracked cleanup dynamically, expanded `redactSecrets()` to redact email tokens (`@`), `Cookie`, `Set-Cookie`, JSON `token`, and `x-api-key`, and added `## Endpoint Contract Details` to generated inventories.
- **Labels, Validator & CI:**
  - Relabeled Section 6 in `api-test-patterns.md` to clarify Go is a router wiring template.
  - Added redaction unit test (`tests/fixtures/express-sample/test-redaction.mjs`) and strengthened `tests/validate.py` and `.github/workflows/validate.yml`.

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
