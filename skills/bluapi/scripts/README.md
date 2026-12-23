# bluapi deterministic helpers

Zero-dependency **Node.js ESM** helpers (verified on Node 22 and Node 26). They are installed together with the skill and are the single source of truth for log redaction, runner reporting, result normalization, report/inventory rendering, artifact validation, and target-safety preflight.

| Module | Exports / Role | Purpose |
|---|---|---|
| `redact.mjs` | `redactSecrets`, `isSensitiveKeyName` | Redact auth headers, cookies, JSON (raw/escaped/single-quoted/dotted/spaced keys), URL credentials, JWTs, AWS/OpenAI/GitHub keys, PEM private keys, and sensitive keys such as `refresh_token`, `id_token`, `client_secret`, and `set-cookie`. |
| `node-json-reporter.mjs` | Node `--test` custom reporter | Emits deterministic `{ results: [...] }` JSON for `node --test`, filtering `suite` containers and preserving `TODO`/`SKIP` flags and assertion `expected`/`actual`. |
| `runner-results.mjs` | `normalizeRunnerResults`, `indexRunnerResults`, `extractTestId` | Normalize Node test JSON envelope, Playwright JSON, Jest/Vitest JSON, pytest/PHPUnit/Java/Deno/ExUnit JUnit XML, `go test -json`, .NET `.trx`, Rust `cargo test`, Ruby `rspec --format json`, and Dart `dart test` JSON into `{ id, name, kind: "test", status, flags, raw }`. |
| `aggregate-report.mjs` | `aggregateReport`, `blockerReason` | Compute metrics, endpoint statuses, observed-but-not-accepted counts, and status precedence (`BLOCKED` > `FAIL` > `partial` > `PASS`). Xfail/xpass/todo/incomplete never count as `PASS`; flaky retries and cleanup failures prevent `PASS`. |
| `render-report.mjs` | `renderReport`, `renderInventory`, `generateArtifactsFromConfig`, CLI (`--generate`, `--validate`) | Single-command pipeline (`--generate --config <run.json> --runner-output <file> --framework <name>`) plus Markdown renderers (`safeFence`, `safeInline`, `computeRegressionDelta`) for any language/runner. |
| `validate-artifacts.mjs` | `validateArtifacts` (CLI) | Validate inventory vs report consistency (endpoint IDs/statuses, counts, required/unmapped metrics, required sections, preflight/cleanup/flaky constraints). |
| `safety-preflight.mjs` | `checkTargetSafety`, `isLoopbackOrPrivateHost` | Parse the base URL and inspect `process.env` plus `.env*` files; allow only loopback/private targets by default and reject public targets or production indicators (`NODE_ENV=production`, `.env.production`, remote DB URLs) unless the user explicitly opts in. |
| `mcp_server.mjs` | Stdio MCP server | Exposes `bluapi_safety_preflight`, `bluapi_redact`, `bluapi_validate_artifacts`, and `bluapi_generate_report` to MCP IDEs (`node "<installed-skill>/scripts/mcp_server.mjs"`). |
| `bluapi_cli.py` | Python 3 parity CLI | Zero-dependency Python 3 equivalent (`safety-preflight`, `redact`, `validate-artifacts`, `generate`) for non-Node environments. |

## Resolving `<installed-skill>` & Portability Rules

- **Do NOT assume `skills/bluapi/scripts/` exists inside a user's target project.** When installed via `install.sh` / `install.ps1`, the helpers live in the installed skill directory (e.g., `.codex/skills/bluapi/scripts/` for project scope or `~/.codex/skills/bluapi/scripts/` / `%USERPROFILE%\.codex\skills\bluapi\scripts\` for global scope).
- **Keep project test files portable:** Generated test suites committed to a target repo under `tests/api/` should stay **self-contained** (using only the target project's runner/assertions) so CI and teammates without a global `~/.codex/` directory can run them cleanly. Reserve `<installed-skill>/scripts/*.mjs` for agent/orchestrator execution and artifact generation in Stages 5–6.

## CLI

Generate finalized `api-inventory.md` + `run test (N+1).md` + validation from any language's runner output:

```bash
node "<installed-skill>/scripts/render-report.mjs" --generate \
  --config bluapi-run.json \
  --runner-output results.xml \
  --framework pytest \
  --out-dir blu-result/bluapi
```

Validate an existing inventory/report pair:

```bash
node "<installed-skill>/scripts/validate-artifacts.mjs" \
  --inventory blu-result/bluapi/api-inventory.md \
  --report "blu-result/bluapi/reports/run test (1).md"
```

## Orchestrator Usage (ESM)

```js
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const scriptsDir = path.resolve(process.env.BLUAPI_SKILL_DIR, 'scripts');
const { redactSecrets } = await import(pathToFileURL(path.join(scriptsDir, 'redact.mjs')).href);
const { normalizeRunnerResults, indexRunnerResults } = await import(pathToFileURL(path.join(scriptsDir, 'runner-results.mjs')).href);
const { aggregateReport } = await import(pathToFileURL(path.join(scriptsDir, 'aggregate-report.mjs')).href);
const { renderReport, renderInventory } = await import(pathToFileURL(path.join(scriptsDir, 'render-report.mjs')).href);
const { validateArtifacts } = await import(pathToFileURL(path.join(scriptsDir, 'validate-artifacts.mjs')).href);
const { checkTargetSafety } = await import(pathToFileURL(path.join(scriptsDir, 'safety-preflight.mjs')).href);
```

Run target safety preflight before starting a server or issuing requests. Pass `allowRemote` / `allowProduction` only after the user explicitly authorizes that target.