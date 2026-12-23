# bluapi deterministic helpers

Zero-dependency **Node.js ESM** helpers (verified on Node 22 and Node 26). They are installed together with the skill and are the single source of truth for log redaction, runner result normalization, report aggregation, artifact validation, and target-safety preflight.

| Module | Exports | Purpose |
|---|---|---|
| `redact.mjs` | `redactSecrets`, `isSensitiveKeyName` | Redact auth headers, cookies, JSON (raw/escaped/single-quoted/dotted/spaced keys), URL credentials, JWTs, AWS/OpenAI/GitHub keys, PEM private keys, and sensitive keys such as `refresh_token`, `id_token`, `client_secret`, and `set-cookie`. |
| `runner-results.mjs` | `normalizeRunnerResults`, `indexRunnerResults`, `extractTestId` | Normalize Node test JSON envelope, Playwright JSON, Jest/Vitest JSON, pytest/PHPUnit JUnit XML, and `go test -json` into `{ id, name, kind: "test", status, flags, raw }`; drop suite containers, map framework skip/todo/xfail/xpass/incomplete statuses, separate unmapped tests, and reject duplicate `T-xxx`. |
| `aggregate-report.mjs` | `aggregateReport`, `blockerReason` | Compute metrics, endpoint statuses, observed-but-not-accepted counts, and status precedence (`BLOCKED` > `FAIL` > `partial` > `PASS`). Xfail/xpass/todo/incomplete never count as `PASS`; flaky retries and cleanup failures prevent `PASS`. |
| `validate-artifacts.mjs` | `validateArtifacts` (CLI) | Validate inventory vs report consistency (endpoint IDs/statuses, counts, required/unmapped metrics, required sections, preflight/cleanup/flaky constraints). |
| `safety-preflight.mjs` | `checkTargetSafety`, `isLoopbackOrPrivateHost` | Parse the base URL and allow only loopback/private targets by default; reject public targets or production indicators (`NODE_ENV=production`, `.env.production`, remote DB URLs) unless the user explicitly opts in. |

## CLI

Validate a generated inventory/report pair:

```bash
node skills/bluapi/scripts/validate-artifacts.mjs \
  --inventory blu-result/bluapi/api-inventory.md \
  --report "blu-result/bluapi/reports/run test (1).md"
```

## Usage from generated tests

```js
import { redactSecrets } from '<installed-skill>/scripts/redact.mjs';
import { normalizeRunnerResults, indexRunnerResults } from '<installed-skill>/scripts/runner-results.mjs';
import { aggregateReport } from '<installed-skill>/scripts/aggregate-report.mjs';
import { validateArtifacts } from '<installed-skill>/scripts/validate-artifacts.mjs';
import { checkTargetSafety } from '<installed-skill>/scripts/safety-preflight.mjs';
```

Run target safety preflight before starting a server or issuing requests. Pass `allowRemote` / `allowProduction` only after the user explicitly authorizes that target.
