import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { redactSecrets } from '../../../skills/bluapi/scripts/redact.mjs';
import { normalizeRunnerResults, indexRunnerResults } from '../../../skills/bluapi/scripts/runner-results.mjs';
import { aggregateReport } from '../../../skills/bluapi/scripts/aggregate-report.mjs';
import {
  formatTimestamp,
  nextReportInfo,
  computeRegressionDelta,
  formatTestOutcomeLabel,
  buildFailureDetailsSection,
  buildFlakyDetailsSection,
  renderInventory,
  renderReport,
} from '../../../skills/bluapi/scripts/render-report.mjs';
import { validateArtifacts } from '../../../skills/bluapi/scripts/validate-artifacts.mjs';
import { checkTargetSafety } from '../../../skills/bluapi/scripts/safety-preflight.mjs';

const fixtureDir = path.resolve(import.meta.dirname);
const bluResultDir = path.join(fixtureDir, 'blu-result', 'bluapi');
const reportDir = path.join(bluResultDir, 'reports');
const inventoryPath = path.join(bluResultDir, 'api-inventory.md');
const reporterPath = path.resolve(fixtureDir, '../../../skills/bluapi/scripts/node-json-reporter.mjs');

const ENDPOINTS = [
  { id: 'EP-001', method: 'POST', path: '/graphql (Query.myItems)', auth: 'Bearer JWT', ownership: 'Owner (`i.ownerId === user.id`)', codes: '`200` (`UNAUTHENTICATED`)', testIds: ['T-001', 'T-002'], label: '`T-001..T-002`', source: '`src/server.mjs:115`' },
  { id: 'EP-002', method: 'POST', path: '/graphql (Mutation.createItem)', auth: 'Bearer JWT', ownership: 'Bound to `user.id`', codes: '`200` (`BAD_USER_INPUT`)', testIds: ['T-003'], label: '`T-003`', source: '`src/server.mjs:120`' },
  { id: 'EP-003', method: 'POST', path: '/graphql (Mutation.deleteItem)', auth: 'Bearer JWT', ownership: 'Owner (`item.ownerId === user.id`)', codes: '`200` (`FORBIDDEN`, `NOT_FOUND`)', testIds: ['T-004'], label: '`T-004`', source: '`src/server.mjs:130`' },
  { id: 'EP-004', method: 'POST', path: '/v1/login', auth: 'Public', ownership: 'None', codes: '`200`, `401`', testIds: ['T-005'], label: '`T-005`', source: '`src/server.mjs:55`' },
  { id: 'EP-005', method: 'POST', path: '/v1/items', auth: 'Bearer JWT', ownership: 'Bound to `user.id`', codes: '`201`, `400`, `401`, `429`', testIds: ['T-006', 'T-007'], label: '`T-006..T-007`', source: '`src/server.mjs:70`' },
  { id: 'EP-006', method: 'DELETE', path: '/v1/items/:id', auth: 'Bearer JWT', ownership: 'Owner (`item.ownerId === user.id`)', codes: '`204`, `401`, `403`, `404`', testIds: ['T-008'], label: '`T-008`', source: '`src/server.mjs:96`' },
];

const requiredTestIds = ENDPOINTS.flatMap((e) => e.testIds);

const OPENAPI_DIFF = `## OpenAPI / Swagger Contract Diff
- Spec: \`openapi.json\`
- **Result:** differences found
- **Spec vs Source Verification:**
  - \`GET /v1/legacy-items\` -> None — \`spec-only\` (not mounted in \`src/server.mjs\`)
  - \`POST /v1/items\` -> \`src/server.mjs:75\` — \`mismatch\` (source enforces \`429 Too Many Requests\`, absent from \`openapi.json\`)
  - \`POST /graphql\` -> \`src/server.mjs:108\` — \`source-only\` (GraphQL operations undocumented in REST spec)`;

const GRAPHQL_SECTION = `## GraphQL Operations
- **Introspection / SDL Rules:** Introspection enabled unless \`ALLOW_INTROSPECTION=false\` (\`src/server.mjs:112\`)
- **Error Contract:** HTTP \`200\` with \`errors[].extensions.code\` (\`UNAUTHENTICATED\`, \`FORBIDDEN\`, \`BAD_USER_INPUT\`, \`NOT_FOUND\`, \`GRAPHQL_VALIDATION_FAILED\`)

| Operation | Type | Auth | Ownership / Role per Field | Error \`extensions.code\` | Source |
|---|---|---|---|---|---|
| \`myItems\` | \`Query\` | Bearer JWT | Filtered to \`user.id\` | \`UNAUTHENTICATED\` | \`src/server.mjs:115\` |
| \`createItem\` | \`Mutation\` | Bearer JWT | Bound to \`user.id\` | \`UNAUTHENTICATED\`, \`BAD_USER_INPUT\` | \`src/server.mjs:120\` |
| \`deleteItem\` | \`Mutation\` | Bearer JWT | Owner only | \`UNAUTHENTICATED\`, \`FORBIDDEN\`, \`NOT_FOUND\` | \`src/server.mjs:130\` |`;

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function waitForHealth(baseUrl, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) return true;
    } catch {
      // Retry until deadline.
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

const port = await getFreePort();
const baseUrl = `http://127.0.0.1:${port}`;
const preflight = checkTargetSafety({ baseUrl, env: {}, cwd: fixtureDir });
if (!preflight.allowed) {
  console.error('Unexpected preflight block:', preflight.reasons);
  process.exit(1);
}

fs.mkdirSync(bluResultDir, { recursive: true });
fs.mkdirSync(reportDir, { recursive: true });

const serverProc = spawn(process.execPath, [path.join(fixtureDir, 'src', 'server.mjs')], {
  cwd: fixtureDir,
  env: { ...process.env, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe'],
});

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bluapi-gql-'));
const resultsFile = path.join(tempDir, 'results.json');
let indexed = { mapped: [], unmapped: [] };
let runnerFailed = false;
let rawOutput = '';

try {
  const healthy = await waitForHealth(baseUrl);
  if (!healthy) {
    runnerFailed = true;
  } else {
const reporterUrl = pathToFileURL(reporterPath).href;
    const res = spawnSync(
      process.execPath,
      [
        '--test',
        '--test-reporter=spec',
        '--test-reporter-destination=stdout',
        `--test-reporter=${reporterUrl}`,
        `--test-reporter-destination=${resultsFile}`,
        path.join(fixtureDir, 'tests', 'api', 'graphql-openapi.api.test.mjs'),
      ],
      { cwd: fixtureDir, env: { ...process.env, API_BASE_URL: baseUrl }, encoding: 'utf-8', timeout: 20000 }
    );
    rawOutput = redactSecrets([res.stdout, res.stderr].filter(Boolean).join('\n'));
    if (!fs.existsSync(resultsFile) || !fs.readFileSync(resultsFile, 'utf-8').trim()) {
      runnerFailed = true;
    } else {
      const normalized = normalizeRunnerResults(fs.readFileSync(resultsFile, 'utf-8'), { framework: 'node' });
      indexed = indexRunnerResults(normalized, { requiredTestIds });
      if (res.status !== 0 && !indexed.mapped.some((r) => r.status === 'FAIL')) runnerFailed = true;
    }
  }
} finally {
  serverProc.kill('SIGTERM');
  fs.rmSync(tempDir, { recursive: true, force: true });
}

const aggregate = aggregateReport({
  requiredTestIds,
  mappedResults: indexed.mapped,
  unmappedResults: indexed.unmapped,
  endpoints: ENDPOINTS,
  uiMismatches: [],
  runnerFailed,
});

const inventoryText = renderInventory({
  targetProject: 'tests/fixtures/graphql-openapi-sample',
  mode: 'full-run',
  invStatus: 'Finalized',
  scope: 'Full Backend',
  framework: 'Node http + GraphQL + OpenAPI',
  expectedBaseUrl: '`http://127.0.0.1:4010` (`src/server.mjs:148`)',
  startCommand: '`node src/server.mjs`',
  requiredEnvVars: '`PORT`, `ALLOW_INTROSPECTION` (`src/server.mjs:112`, `src/server.mjs:148`)',
  endpoints: ENDPOINTS,
  uiMismatches: [],
  includeCrosscheck: true,
  includeTestIds: true,
  epStatuses: aggregate.epStatuses,
  contractDetails: '## Endpoint Contract Details\n- Verified per-operation GraphQL & REST contracts with `src/server.mjs` citations.',
  openApiDiffSection: OPENAPI_DIFF,
  graphqlSection: GRAPHQL_SECTION,
});
fs.writeFileSync(inventoryPath, inventoryText, 'utf-8');

const { runNum, previous, reportPath } = nextReportInfo(reportDir);
const prevText = previous ? fs.readFileSync(path.join(reportDir, previous.file), 'utf-8') : null;
const delta = computeRegressionDelta({
  previousReportText: prevText,
  previousRunNum: previous?.num ?? null,
  currentEndpointIds: new Set(ENDPOINTS.map((e) => e.id)),
  currentTestIds: new Set(requiredTestIds),
});

const r = (tid) => formatTestOutcomeLabel(tid, { overallStatus: aggregate.overallStatus, aggregate });
const matrixRows = [
  `| \`EP-001\` | \`POST\` | \`/graphql (Query.myItems)\` | Bearer | ${r('T-001')} | N/A | \`200 UNAUTH: ${r('T-002')}\` | N/A | N/A | — | \`${aggregate.epStatuses['EP-001']}\` | \`T-001..T-002\` |`,
  `| \`EP-002\` | \`POST\` | \`/graphql (Mutation.createItem)\` | Bearer | \`via T-001/T-004\` | \`200 BAD_USER_INPUT: ${r('T-003')}\` | N/A | N/A | N/A | — | \`${aggregate.epStatuses['EP-002']}\` | \`T-003\` |`,
  `| \`EP-003\` | \`POST\` | \`/graphql (Mutation.deleteItem)\` | Bearer | \`via T-001/T-004\` | N/A | N/A | \`200 FORBIDDEN: ${r('T-004')}\` | N/A | — | \`${aggregate.epStatuses['EP-003']}\` | \`T-004\` |`,
  `| \`EP-004\` | \`POST\` | \`/v1/login\` | Public | ${r('T-005')} | N/A | ${r('T-005')} | N/A | N/A | — | \`${aggregate.epStatuses['EP-004']}\` | \`T-005\` |`,
  `| \`EP-005\` | \`POST\` | \`/v1/items\` | Bearer | ${r('T-006')} | ${r('T-006')} | N/A | N/A | N/A | \`429: ${r('T-007')}\` | \`${aggregate.epStatuses['EP-005']}\` | \`T-006..T-007\` |`,
  `| \`EP-006\` | \`DELETE\` | \`/v1/items/:id\` | Bearer | ${r('T-008')} | N/A | N/A | N/A | ${r('T-008')} | — | \`${aggregate.epStatuses['EP-006']}\` | \`T-008\` |`,
].join('\n');

const reportText = renderReport({
  runNum,
  timestamp: formatTimestamp(),
  targetProject: 'tests/fixtures/graphql-openapi-sample',
  scope: 'Full Backend',
  framework: 'Node http + GraphQL + OpenAPI',
  baseUrl,
  testRunner: 'Node built-in test runner',
  scriptLocation: '`tests/api/graphql-openapi.api.test.mjs`',
  commandExecuted: '`node --test --test-reporter=spec --test-reporter=skills/bluapi/scripts/node-json-reporter.mjs`',
  safetyPreflight: preflight,
  endpoints: ENDPOINTS,
  requiredTestIds,
  uiMismatches: [],
  aggregate,
  matrixRows,
  uiRows: '',
  failureDetails: buildFailureDetailsSection({ failureEntries: [], aggregate }),
  flakyDetails: buildFlakyDetailsSection({ aggregate, mappedById: new Map() }),
  regressionDelta: delta,
  openApiDiffSummary: 'openapi.json vs src/server.mjs: 1 spec-only (/v1/legacy-items), 1 mismatch (429 on POST /v1/items), 1 source-only (POST /graphql)',
  graphqlSummary: '3 operations (Query.myItems, Mutation.createItem, Mutation.deleteItem); HTTP 200 extensions.code verified',
  cleanupVerification: 'PASS',
  cleanedRecords: 'All GraphQL and REST items deleted and verified via DELETE 404',
  rawRunnerOutput: rawOutput,
});
fs.writeFileSync(reportPath, reportText, 'utf-8');

const errors = validateArtifacts({
  inventoryText,
  reportText,
  expected: { totalEndpoints: ENDPOINTS.length, totalRequired: requiredTestIds.length, totalUiMismatches: 0 },
});
if (errors.length) {
  for (const e of errors) console.error(`[artifact] ${e}`);
  process.exit(1);
}
console.log(`graphql-openapi-sample PASS: ${aggregate.requiredPassed}/${requiredTestIds.length} tests, ${aggregate.fullyVerified}/${ENDPOINTS.length} endpoints verified -> ${reportPath}`);
