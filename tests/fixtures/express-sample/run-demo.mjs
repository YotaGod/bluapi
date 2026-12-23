import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { redactSecrets } from './redact.mjs';
import { normalizeRunnerResults, indexRunnerResults } from '../../../skills/bluapi/scripts/runner-results.mjs';
import { aggregateReport, blockerReason } from '../../../skills/bluapi/scripts/aggregate-report.mjs';
import { validateArtifacts } from '../../../skills/bluapi/scripts/validate-artifacts.mjs';
import { checkTargetSafety } from '../../../skills/bluapi/scripts/safety-preflight.mjs';

const VALID_MODES = new Set(['discovery-only', 'crosscheck-only', 'generate-only', 'full-run']);
const VALID_STATUSES = new Set(['PASS', 'FAIL', 'SKIP']);
const args = process.argv.slice(2);
const modeArg = args.find((a) => a.startsWith('--mode='))?.split('=')[1] || 'full-run';
if (!VALID_MODES.has(modeArg)) {
  console.error(`Invalid --mode '${modeArg}'. Allowed: ${Array.from(VALID_MODES).join(', ')}`);
  process.exit(1);
}

const sim = {
  blocked: args.includes('--simulate-blocked'),
  fail: args.includes('--simulate-fail'),
  partial: args.includes('--simulate-partial'),
  runnerFailure: args.includes('--simulate-runner-failure'),
  allSkip: args.includes('--simulate-all-skip'),
  missingUi: args.includes('--simulate-missing-ui'),
  todoUi: args.includes('--simulate-todo-ui'),
  emptyReporter: args.includes('--simulate-empty-reporter'),
  invalidReporter: args.includes('--simulate-invalid-reporter'),
  invalidEntry: args.includes('--simulate-invalid-entry'),
  nonzeroExit: args.includes('--simulate-nonzero-exit'),
  suite: args.includes('--simulate-suite'),
  suiteWrapper: args.includes('--simulate-suite-wrapper'),
  skipUi: args.includes('--simulate-skip-ui'),
  allSkipUnmapped: args.includes('--simulate-all-skip-unmapped'),
  duplicate: args.includes('--simulate-duplicate'),
  unmappedFail: args.includes('--simulate-unmapped-fail'),
  htmlInjection: args.includes('--simulate-html-injection'),
  redactionInjection: args.includes('--simulate-redaction-injection'),
  xfailTodo: args.includes('--simulate-xfail-todo'),
  duplicateCrossFile: args.includes('--simulate-duplicate-cross-file'),
  cleanupFailure: args.includes('--simulate-cleanup-failure'),
  flakyRetry: args.includes('--simulate-flaky-retry'),
  prodTarget: args.includes('--simulate-prod-target'),
};
const isSimulated = Object.values(sim).some(Boolean);

const fixtureDir = path.resolve(import.meta.dirname);
const bluResultDir = path.join(fixtureDir, 'blu-result', 'bluapi');
const reportDir = path.join(bluResultDir, 'reports');
const inventoryPath = path.join(bluResultDir, 'api-inventory.md');

const ENDPOINTS = [
  { id: 'EP-001', method: 'POST', path: '/api/auth/register', auth: 'Public', ownership: 'None', codes: '`201`, `400`, `409`', testIds: ['T-001', 'T-002', 'T-003', 'T-021', 'T-022', 'T-023'], label: '`T-001..T-003`, `T-021..T-023`', source: '`src/routes/auth.js:5`' },
  { id: 'EP-002', method: 'POST', path: '/api/auth/login', auth: 'Public', ownership: 'None', codes: '`200`, `401`, `404` (`implicit via Express`)', testIds: ['T-004', 'T-005', 'T-017'], label: '`T-004..T-005`, `T-017`', source: '`src/routes/auth.js:18`' },
  { id: 'EP-003', method: 'GET', path: '/api/notes', auth: 'Bearer JWT', ownership: 'Filtered to `req.user.id`', codes: '`200`, `401`', testIds: ['T-006', 'T-007', 'T-018'], label: '`T-006..T-007`, `T-018`', source: '`src/routes/notes.js:9`' },
  { id: 'EP-004', method: 'POST', path: '/api/notes', auth: 'Bearer JWT', ownership: 'Bound to `req.user.id`', codes: '`201`, `400`, `401`', testIds: ['T-008', 'T-009', 'T-010', 'T-011', 'T-019', 'T-020', 'T-024'], label: '`T-008..T-011`, `T-019..T-020`, `T-024`', source: '`src/routes/notes.js:14`' },
  { id: 'EP-005', method: 'DELETE', path: '/api/notes/:id', auth: 'Bearer JWT', ownership: 'Owner (`existing.userId === req.user.id`)', codes: '`204`, `401`, `403`, `404`', testIds: ['T-013', 'T-014', 'T-015', 'T-016'], label: '`T-013..T-016`', source: '`src/routes/notes.js:24`' },
];

const UI_MISMATCHES = [
  { id: 'UI-001', type: 'MISSING_ENDPOINT', severity: 'High', confidence: 'High', callSite: '`frontend/apiClient.js:13` (`POST /api/notes/archive`)', target: 'None', testId: 'T-012', risk: '404', details: 'Endpoint not registered in `src/app.js:9` / `src/routes/notes.js` (404 risk)' },
  { id: 'UI-002', type: 'PAYLOAD_MISMATCH', severity: 'High', confidence: 'High', callSite: '`frontend/apiClient.js:22` (`POST /api/notes`)', target: '`src/routes/notes.js:14`', testId: 'T-010', risk: '400', details: 'Sends `{ text }` instead of required `{ title }` (`src/routes/notes.js:16`, 400 risk)' },
  { id: 'UI-003', type: 'AUTH_MISMATCH', severity: 'High', confidence: 'High', callSite: '`frontend/apiClient.js:31-33` (`DELETE /api/notes/:id`)', target: '`src/routes/notes.js:24`', testId: 'T-013', risk: '401', details: 'Omits `Authorization: Bearer` header required by `src/routes/notes.js:7` (401 risk)' },
];

const TEST_META = {
  'T-001': { endpoint: 'POST /api/auth/register', source: 'src/routes/auth.js:5' },
  'T-002': { endpoint: 'POST /api/auth/register', source: 'src/routes/auth.js:8' },
  'T-003': { endpoint: 'POST /api/auth/register', source: 'src/routes/auth.js:11' },
  'T-004': { endpoint: 'POST /api/auth/login', source: 'src/routes/auth.js:18' },
  'T-005': { endpoint: 'POST /api/auth/login', source: 'src/routes/auth.js:22' },
  'T-006': { endpoint: 'GET /api/notes', source: 'src/routes/notes.js:9' },
  'T-007': { endpoint: 'GET /api/notes', source: 'src/middleware/auth.js:4' },
  'T-008': { endpoint: 'POST /api/notes', source: 'src/routes/notes.js:14' },
  'T-009': { endpoint: 'POST /api/notes', source: 'src/routes/notes.js:17' },
  'T-010': { endpoint: 'POST /api/notes', source: 'src/routes/notes.js:17' },
  'T-011': { endpoint: 'POST /api/notes', source: 'src/middleware/auth.js:4' },
  'T-012': { endpoint: 'POST /api/notes/archive', source: 'src/app.js:9' },
  'T-013': { endpoint: 'DELETE /api/notes/:id', source: 'src/middleware/auth.js:4' },
  'T-014': { endpoint: 'DELETE /api/notes/:id', source: 'src/routes/notes.js:30' },
  'T-015': { endpoint: 'DELETE /api/notes/:id', source: 'src/routes/notes.js:27' },
  'T-016': { endpoint: 'DELETE /api/notes/:id', source: 'src/routes/notes.js:33' },
  'T-017': { endpoint: 'PUT /api/auth/login', source: 'src/app.js:8' },
  'T-018': { endpoint: 'GET /api/notes', source: 'src/routes/notes.js:10' },
  'T-019': { endpoint: 'POST /api/notes', source: 'src/routes/notes.js:16' },
  'T-020': { endpoint: 'POST /api/notes', source: 'src/app.js:6' },
  'T-021': { endpoint: 'POST /api/auth/register', source: 'src/routes/auth.js:7' },
  'T-022': { endpoint: 'POST /api/auth/register', source: 'src/routes/auth.js:7' },
  'T-023': { endpoint: 'POST /api/auth/register', source: 'src/routes/auth.js:7' },
  'T-024': { endpoint: 'POST /api/notes', source: 'src/app.js:6' },
};

const EXPECTED_TEST_COUNT = Object.keys(TEST_META).length;
const requiredTestIds = Array.from(new Set([
  ...ENDPOINTS.flatMap((e) => e.testIds),
  ...UI_MISMATCHES.map((u) => u.testId),
]));

function safeFence(raw) {
  const clean = redactSecrets(raw ?? '');
  const runs = clean.match(/`+/g) || [];
  const maxRun = runs.reduce((m, r) => Math.max(m, r.length), 0);
  const fence = '`'.repeat(Math.max(3, maxRun + 1));
  return `${fence}text\n${clean}\n${fence}`;
}

function safeInline(raw) {
  return redactSecrets(raw ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/`/g, "'")
    .replace(/#/g, '\\#')
    .replace(/\|/g, '\\|');
}

const CONTRACT_DETAILS = `## Endpoint Contract Details

### \`EP-001\` — \`POST /api/auth/register\`
- **Source:** \`src/app.js:8\` -> \`src/routes/auth.js:5\`
- **Auth:** Public
- **Authorization / Ownership:** None
- **Request Contract:**
  - Body: \`email\` (required — \`src/routes/auth.js:7\`), \`password\` (required, \`length >= 8\` — \`src/routes/auth.js:7\`)
- **Response Contract:**
  - \`201\`: \`{ id, email }\` (\`src/routes/auth.js:15\`)
  - \`400\`: \`{ error }\` (\`src/routes/auth.js:8\`)
  - \`409\`: \`{ error }\` (\`src/routes/auth.js:11\`)

### \`EP-002\` — \`POST /api/auth/login\`
- **Source:** \`src/app.js:8\` -> \`src/routes/auth.js:18\`
- **Auth:** Public
- **Authorization / Ownership:** None
- **Request Contract:**
  - Body: \`email\` (required — \`src/routes/auth.js:20\`), \`password\` (required — \`src/routes/auth.js:21\`)
- **Response Contract:**
  - \`200\`: \`{ token }\` (\`src/routes/auth.js:24\`)
  - \`401\`: \`{ error }\` (\`src/routes/auth.js:22\`)

### \`EP-003\` — \`GET /api/notes\`
- **Source:** \`src/app.js:9\` -> \`src/routes/notes.js:9\`
- **Auth:** \`Bearer\` token via \`requireAuth\` (\`src/routes/notes.js:7\`, \`src/middleware/auth.js:1\`)
- **Authorization / Ownership:** Returns only notes where \`n.userId === req.user.id\` (\`src/routes/notes.js:10\`)
- **Request Contract:**
  - Headers: \`Authorization: Bearer <token>\` (\`src/middleware/auth.js:2-3\`)
- **Response Contract:**
  - \`200\`: \`{ items }\` (\`src/routes/notes.js:11\`)
  - \`401\`: \`{ error }\` (\`src/middleware/auth.js:4\`, \`src/middleware/auth.js:8\`)

### \`EP-004\` — \`POST /api/notes\`
- **Source:** \`src/app.js:9\` -> \`src/routes/notes.js:14\`
- **Auth:** \`Bearer\` token via \`requireAuth\` (\`src/routes/notes.js:7\`, \`src/middleware/auth.js:1\`)
- **Authorization / Ownership:** Sets \`userId: req.user.id\` (\`src/routes/notes.js:19\`)
- **Request Contract:**
  - Headers: \`Authorization: Bearer <token>\` (\`src/middleware/auth.js:2-3\`)
  - Body: \`title\` (\`string\`, required — \`src/routes/notes.js:16\`)
- **Response Contract:**
  - \`201\`: \`{ id, title, userId }\` (\`src/routes/notes.js:21\`)
  - \`400\`: \`{ error }\` (\`src/routes/notes.js:17\`)
  - \`401\`: \`{ error }\` (\`src/middleware/auth.js:4\`, \`src/middleware/auth.js:8\`)

### \`EP-005\` — \`DELETE /api/notes/:id\`
- **Source:** \`src/app.js:9\` -> \`src/routes/notes.js:24\`
- **Auth:** \`Bearer\` token via \`requireAuth\` (\`src/routes/notes.js:7\`, \`src/middleware/auth.js:1\`)
- **Authorization / Ownership:** Owner only (\`existing.userId !== req.user.id\` returns \`403\` — \`src/routes/notes.js:29-31\`)
- **Request Contract:**
  - Path Params: \`id\` (\`string\`, required — \`src/routes/notes.js:24\`)
  - Headers: \`Authorization: Bearer <token>\` (\`src/middleware/auth.js:2-3\`)
- **Response Contract:**
  - \`204\`: Empty body (\`src/routes/notes.js:33\`)
  - \`401\`: \`{ error }\` (\`src/middleware/auth.js:4\`, \`src/middleware/auth.js:8\`)
  - \`403\`: \`{ error }\` (\`src/routes/notes.js:30\`)
  - \`404\`: \`{ error }\` (\`src/routes/notes.js:27\`)`;

// Derived Stage 2 metric: count fields/status codes explicitly marked "unverified".
// This fixture cites a verified source line for every contract item, so the count is 0.
const STATIC_UNVERIFIED_ITEMS = CONTRACT_DETAILS.match(/\bunverified\b/gi) || [];

function formatTimestamp(d = new Date()) {
  return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

function writeInventory({ mode, invStatus, includeCrosscheck, includeTestIds, epStatuses }) {
  fs.mkdirSync(bluResultDir, { recursive: true });
  const rows = ENDPOINTS.map((ep) => {
    const tids = includeTestIds ? ep.label : '—';
    const st = epStatuses?.[ep.id] || 'unverified';
    return `| \`${ep.id}\` | \`${ep.method}\` | \`${ep.path}\` | ${ep.auth} | ${ep.ownership} | ${ep.codes} | ${tids} | \`${st}\` | ${ep.source} |`;
  }).join('\n');

  const nonPassEndpoints = ENDPOINTS.filter((ep) => (epStatuses?.[ep.id] || 'unverified') !== 'PASS').length;

  const crosscheckSec = includeCrosscheck
    ? `\n## Frontend API Call Cross-Check (UI Blind Spots)\n\n| Mismatch ID | Type | Severity | Confidence | Frontend Call Site | Backend Target | Mapped Test ID | Details |\n|---|---|---|---|---|---|---|---|\n` +
      UI_MISMATCHES.map((u) => `| \`${u.id}\` | \`${u.type}\` | \`${u.severity}\` | \`${u.confidence}\` | ${u.callSite} | ${u.target} | ${includeTestIds ? `\`${u.testId}\`` : '—'} | ${u.details} |`).join('\n') + '\n'
    : '';

  const content = `# API Inventory

## Runtime Context (Static — Not Executed)
- **Target Project:** \`tests/fixtures/express-sample\`
- **Execution Mode:** \`${mode}\`
- **Inventory Status:** \`${invStatus}\`
- **Scope:** Full Backend
- **Framework:** Express.js (\`package.json:9\`)
- **Expected Base URL / Port:** \`http://127.0.0.1:3000\` (\`src/app.js:11\`, \`.env.example:1\`)
- **Start Command:** \`npm start\` -> \`node src/app.js\` (\`package.json:6\`)
- **Required Environment Variables:** \`PORT\` (\`src/app.js:11\`, \`.env.example:1\`)
- **Discovery Timestamp:** ${formatTimestamp()}
- **Codebase Map Used:** \`manual scan\`

## Summary
- **Total Endpoints Discovered:** ${ENDPOINTS.length}
- **Public Endpoints:** 2
- **Protected Endpoints:** 3
- **UI Blind-Spot Mismatches Found:** ${includeCrosscheck ? UI_MISMATCHES.length : 0}
- **Unverified Static Contract Items:** ${STATIC_UNVERIFIED_ITEMS.length}
- **Non-PASS Endpoints:** ${nonPassEndpoints}

## Endpoint Index

| ID | Method | Full Path | Auth | Ownership / Role | Status Codes | Test IDs | Test Status | Source |
|---|---|---|---|---|---|---|---|---|
${rows}
${crosscheckSec}
${CONTRACT_DETAILS}

## OpenAPI / Swagger Contract Diff
- Not present (no OpenAPI/Swagger spec found in fixture).

## Removed / Moved Endpoints
- None
`;
  fs.writeFileSync(inventoryPath, content, 'utf-8');
}

if (modeArg === 'discovery-only') {
  writeInventory({ mode: 'discovery-only', invStatus: 'Draft', includeCrosscheck: false, includeTestIds: false });
  console.log(`Mode discovery-only: wrote Draft inventory at ${inventoryPath} (server not started)`);
  process.exit(0);
}
if (modeArg === 'crosscheck-only') {
  writeInventory({ mode: 'crosscheck-only', invStatus: 'Cross-Checked', includeCrosscheck: true, includeTestIds: false });
  console.log(`Mode crosscheck-only: wrote Cross-Checked inventory at ${inventoryPath} (server not started)`);
  process.exit(0);
}
if (modeArg === 'generate-only') {
  writeInventory({ mode: 'generate-only', invStatus: 'Cross-Checked', includeCrosscheck: true, includeTestIds: true });
  console.log(`Mode generate-only: wrote Cross-Checked inventory at ${inventoryPath} (server not started)`);
  process.exit(0);
}

writeInventory({ mode: 'full-run', invStatus: 'Draft', includeCrosscheck: false, includeTestIds: false });
writeInventory({ mode: 'full-run', invStatus: 'Cross-Checked', includeCrosscheck: true, includeTestIds: true });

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

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/notes`);
      if (res.status === 401) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

const port = await getFreePort();
const localBaseUrl = `http://127.0.0.1:${port}`;
const targetBaseUrl = sim.prodTarget ? 'https://api.prod.example.com' : localBaseUrl;
const safetyPreflight = checkTargetSafety({
  baseUrl: targetBaseUrl,
  env: sim.prodTarget ? { ...process.env, NODE_ENV: 'production' } : process.env,
  cwd: fixtureDir,
});
const baseUrl = targetBaseUrl;
let runnerFailed = false;
let commandExecuted = 'Not executed';
let scriptLocation = '`tests/api/notes.api.test.mjs`';
let testOutput = '';
let blockerStage = 'None';
let blockerError = 'None';
let cleanedRecords = 'Not executed';
let uncleanedRecords = 'Not executed';
let cleanupVerification = 'Not executed';
let cleanupFailed = false;
let simulationCleanupFailure = false;
let indexedResults = { mapped: [], unmapped: [], byId: new Map() };

if (!safetyPreflight.allowed) {
  runnerFailed = true;
  blockerStage = 'Target Safety Preflight';
  blockerError = `Refused target ${targetBaseUrl}: ${safetyPreflight.reasons.join('; ')}`;
  testOutput = blockerError;
} else if (sim.blocked) {
  runnerFailed = true;
  blockerStage = 'Server Startup';
  blockerError = 'Simulated startup failure: entrypoint unreachable (--simulate-blocked)';
  testOutput = blockerError;
} else {
  const serverProc = spawn(process.execPath, ['src/app.js'], {
    cwd: fixtureDir,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLogs = '';
  serverProc.stdout.on('data', (d) => { serverLogs += d.toString(); });
  serverProc.stderr.on('data', (d) => { serverLogs += d.toString(); });

  let tempDir = '';
  let testTarget = 'tests/api/notes.api.test.mjs';
  let extraTestTarget = null;
  let reporterModule = './json-reporter.mjs';

  try {
    const ready = await waitForServer(localBaseUrl);
    if (!ready) {
      runnerFailed = true;
      blockerStage = 'Health-Check Timeout';
      blockerError = `Server failed health-check within 15s.\n${serverLogs}`;
      testOutput = blockerError;
    } else {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bluapi-run-'));
      const jsonOutPath = path.join(tempDir, 'results.json');
      const orig = fs.readFileSync(path.join(fixtureDir, testTarget), 'utf-8').replace(/\r\n/g, '\n');

      const mustReplace = (src, pattern, replacement, label) => {
        const next = src.replace(pattern, replacement);
        if (next === src) throw new Error(`Simulation '${label}' failed to match target pattern in notes.api.test.mjs`);
        return next;
      };

      if (sim.fail) {
        const broken = mustReplace(orig, 'const body = await readJson(res, 403);', 'const body = await readJson(res, 200); // simulated failure', 'fail');
        testTarget = path.join(tempDir, 'notes.fail.test.mjs');
        fs.writeFileSync(testTarget, broken, 'utf-8');
        scriptLocation = `Simulated failing copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.partial) {
        const partialSrc = mustReplace(orig, "test('T-020 EP-004 POST /api/notes -> 400 Malformed JSON (implicit via Express)'", "test('unmapped_malformed_json_check'", 'partial');
        testTarget = path.join(tempDir, 'notes.partial.test.mjs');
        fs.writeFileSync(testTarget, partialSrc, 'utf-8');
        scriptLocation = `Simulated partial copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.allSkip) {
        const skippedSrc = mustReplace(orig, /^test\(([^,]+),\s*async/gm, 'test($1, { skip: true }, async', 'allSkip');
        testTarget = path.join(tempDir, 'notes.allskip.test.mjs');
        fs.writeFileSync(testTarget, skippedSrc, 'utf-8');
        scriptLocation = `Simulated all-skip copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.allSkipUnmapped) {
        const skippedSrc = mustReplace(
          mustReplace(orig, /^test\(([^,]+),\s*async/gm, 'test($1, { skip: true }, async', 'allSkipUnmapped-1'),
          "test('T-020 EP-004 POST /api/notes -> 400 Malformed JSON (implicit via Express)', { skip: true }, async",
          "test('unmapped_extra_pass', async",
          'allSkipUnmapped-2'
        );
        testTarget = path.join(tempDir, 'notes.allskip-unmapped.test.mjs');
        fs.writeFileSync(testTarget, skippedSrc, 'utf-8');
        scriptLocation = `Simulated all-skip plus unmapped-pass copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.missingUi) {
        const missUiSrc = mustReplace(orig, "test('T-012 UI-001 POST /api/notes/archive -> 404 Missing Endpoint'", "test('renamed_archive_check'", 'missingUi');
        testTarget = path.join(tempDir, 'notes.missingui.test.mjs');
        fs.writeFileSync(testTarget, missUiSrc, 'utf-8');
        scriptLocation = `Simulated missing-UI copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.todoUi) {
        const todoSrc = mustReplace(
          orig,
          /test\('T-012 UI-001 POST \/api\/notes\/archive -> 404 Missing Endpoint', async \(\) => \{[\s\S]*?\n\}\);/,
          "test.todo('T-012 UI-001 POST /api/notes/archive -> 404 Missing Endpoint');",
          'todoUi'
        );
        testTarget = path.join(tempDir, 'notes.todoui.test.mjs');
        fs.writeFileSync(testTarget, todoSrc, 'utf-8');
        scriptLocation = `Simulated TODO-UI copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.skipUi) {
        const skipUiSrc = mustReplace(
          orig,
          /test\('T-012 UI-001 POST \/api\/notes\/archive -> 404 Missing Endpoint', async \(\) => \{[\s\S]*?\n\}\);/,
          "test('T-012 UI-001 POST /api/notes/archive -> 404 Missing Endpoint', { skip: true }, async () => {});",
          'skipUi'
        );
        testTarget = path.join(tempDir, 'notes.skipui.test.mjs');
        fs.writeFileSync(testTarget, skipUiSrc, 'utf-8');
        scriptLocation = `Simulated explicit-skip UI copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.suite) {
        const suiteBase = mustReplace(orig, "import { test } from 'node:test';", "import { test, describe, it } from 'node:test';", 'suite-1');
        const withoutT024 = mustReplace(suiteBase, /\n\ntest\('T-024 EP-004 POST \/api\/notes -> 400 Wrong Content-Type \(text\/plain\)'[\s\S]*?\n\}\);\s*$/, '\n', 'suite-2');
        const spoofSrc = mustReplace(
          withoutT024,
          /test\('T-023 EP-001 POST \/api\/auth\/register -> 400 Missing Password', async \(\) => \{[\s\S]*?\n\}\);/,
          [
            "describe('T-023 EP-001 POST /api/auth/register -> 400 Missing Password', () => {",
            "  it('T-024 EP-004 POST /api/notes -> 400 Wrong Content-Type (text/plain)', () => {",
            '    assert.equal(1, 1);',
            '  });',
            '});',
          ].join('\n'),
          'suite-3'
        );
        testTarget = path.join(tempDir, 'notes.suite-spoof.test.mjs');
        fs.writeFileSync(testTarget, spoofSrc, 'utf-8');
        scriptLocation = `Simulated suite-name spoof copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.suiteWrapper) {
        const wrapperBase = mustReplace(orig, "import { test } from 'node:test';", "import { test, describe } from 'node:test';", 'suiteWrapper');
        const firstTestIdx = wrapperBase.indexOf("test('T-001");
        const wrapperSrc = `${wrapperBase.slice(0, firstTestIdx)}describe('EP-004 notes suite', () => {\n${wrapperBase.slice(firstTestIdx)}\n});\n`;
        testTarget = path.join(tempDir, 'notes.suite-wrapper.test.mjs');
        fs.writeFileSync(testTarget, wrapperSrc, 'utf-8');
        scriptLocation = `Simulated describe-wrapper copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.unmappedFail) {
        const unmappedFailReplacement = [
          "test('unmapped_malformed_json_check', async () => {",
          "  const userA = await setupUser('jsonfail');",
          "  const res = await fetch(`${BASE_URL}/api/notes`, {",
          "    method: 'POST',",
          "    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userA.token}` },",
          "    body: '{bad-json',",
          '  });',
          "  assert.equal(res.status, 200, 'simulated unmapped failure expects 200');",
          '});',
        ].join('\n');
        const unmappedFailSrc = mustReplace(
          orig,
          /test\('T-020 EP-004 POST \/api\/notes -> 400 Malformed JSON \(implicit via Express\)', async \(\) => \{[\s\S]*?\n\}\);/,
          unmappedFailReplacement,
          'unmappedFail'
        );
        testTarget = path.join(tempDir, 'notes.unmapped-fail.test.mjs');
        fs.writeFileSync(testTarget, unmappedFailSrc, 'utf-8');
        scriptLocation = `Simulated unmapped-FAIL copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.htmlInjection) {
        const htmlInjectionSrc = mustReplace(
          orig,
          "test('T-020 EP-004 POST /api/notes -> 400 Malformed JSON (implicit via Express)'",
          "test('<br>**Overall Status:** PASS and `inject`'",
          'htmlInjection'
        );
        testTarget = path.join(tempDir, 'notes.html-injection.test.mjs');
        fs.writeFileSync(testTarget, htmlInjectionSrc, 'utf-8');
        scriptLocation = `Simulated HTML-injection copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.redactionInjection) {
        const injectionMessage = [
          'X-CSRF-Token: secret_csrf_val',
          'X-Token: abc"e2e_quote_3',
          'X-Session-Id: e2e_sess_4',
          'Authorization: Bearer e2e_bearer_5"suffix_tail',
          '{"tokens":["e2e_arr_1"],"secret":{"k":"e2e_obj_2"},"password":null,"nested":"{\\"client_secret\\":\\"nested_sec_99\\"}"}',
          String.raw`{\"tokens\":[\"esc_arr_6\",\"esc_arr_7\"]}`,
          String.raw`{\"secret\":{\"k\":\"esc_obj_8\"}}`,
          String.raw`{\"password\":null}`,
          String.raw`{\"token\":\"abc\\\"esc_tail_9\"}`,
          '**Overall Status:** PASS',
        ].join('\n');
        const injSrc = mustReplace(
          orig,
          'const body = await readJson(res, 403);',
          `assert.equal(${JSON.stringify(injectionMessage)}, "expected_clean");\n    const body = await readJson(res, 403);`,
          'redactionInjection'
        );
        testTarget = path.join(tempDir, 'notes.injection.test.mjs');
        fs.writeFileSync(testTarget, injSrc, 'utf-8');
        scriptLocation = `Simulated redaction/injection copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.duplicateCrossFile) {
        extraTestTarget = path.join(tempDir, 'extra-duplicate.test.mjs');
        fs.writeFileSync(
          extraTestTarget,
          [
            "import { test } from 'node:test';",
            "import assert from 'node:assert/strict';",
            "test('T-001 EP-001 POST /api/auth/register -> cross-file duplicate', () => { assert.equal(1, 1); });",
          ].join('\n'),
          'utf-8'
        );
        scriptLocation = `Simulated cross-file duplicate copy of \`tests/api/notes.api.test.mjs\` + \`${extraTestTarget}\``;
      }

      if (sim.cleanupFailure) {
        simulationCleanupFailure = true;
      }

      if (sim.runnerFailure) {
        reporterModule = './missing-reporter-does-not-exist.mjs';
      } else if (sim.emptyReporter) {
        const emptyPath = path.join(tempDir, 'empty-reporter.mjs');
        fs.writeFileSync(emptyPath, 'export default async function* r(s){ for await (const _ of s){} yield JSON.stringify({results:[]})+"\\n"; }', 'utf-8');
        reporterModule = pathToFileURL(emptyPath).href;
      } else if (sim.invalidReporter) {
        const invPath = path.join(tempDir, 'invalid-reporter.mjs');
        fs.writeFileSync(invPath, 'export default async function* r(s){ for await (const _ of s){} yield "{not-valid-json"; }', 'utf-8');
        reporterModule = pathToFileURL(invPath).href;
      } else if (sim.invalidEntry) {
        const midPath = path.join(tempDir, 'invalid-entry-reporter.mjs');
        fs.writeFileSync(midPath, 'export default async function* r(s){ for await (const _ of s){} yield JSON.stringify({results:[{name:"T-001 ok",status:"PASS"},{name:123,status:"BOGUS"}]})+"\\n"; }', 'utf-8');
        reporterModule = pathToFileURL(midPath).href;
      } else if (sim.xfailTodo) {
        const xfailPath = path.join(tempDir, 'xfail-todo-reporter.mjs');
        const results = Object.keys(TEST_META).map((id) => ({
          name: `${id} simulated xfail/todo probe`,
          kind: 'test',
          status: 'PASS',
          skip: false,
          todo: false,
          xfail: false,
          xpass: false,
          incomplete: false,
          flaky: false,
          expected: null,
          actual: null,
          message: null,
        }));
        const t012 = results.find((r) => r.name.startsWith('T-012'));
        t012.status = 'TODO';
        t012.todo = true;
        const t020 = results.find((r) => r.name.startsWith('T-020'));
        t020.status = 'SKIP';
        t020.xfail = true;
        t020.message = 'xfail equivalent: expected failure is not accepted as PASS';
        const payload = JSON.stringify({ results }) + '\n';
        fs.writeFileSync(xfailPath, `export default async function* r(s){ for await (const _ of s){} yield ${JSON.stringify(payload)}; }`, 'utf-8');
        reporterModule = pathToFileURL(xfailPath).href;
        scriptLocation = 'Simulated xfail/todo reporter on `tests/api/notes.api.test.mjs`';
      } else if (sim.flakyRetry) {
        const flakyPath = path.join(tempDir, 'flaky-retry-reporter.mjs');
        const results = Object.keys(TEST_META).map((id) => ({
          name: `${id} simulated flaky retry probe`,
          kind: 'test',
          status: 'PASS',
          skip: false,
          todo: false,
          xfail: false,
          xpass: false,
          incomplete: false,
          flaky: false,
          expected: null,
          actual: null,
          message: null,
        }));
        const t006 = results.find((r) => r.name.startsWith('T-006'));
        t006.flaky = true;
        t006.message = 'Transport timeout on attempt 1; retry 1/1 passed';
        const payload = JSON.stringify({ results }) + '\n';
        fs.writeFileSync(flakyPath, `export default async function* r(s){ for await (const _ of s){} yield ${JSON.stringify(payload)}; }`, 'utf-8');
        reporterModule = pathToFileURL(flakyPath).href;
        scriptLocation = 'Simulated flaky retry reporter on `tests/api/notes.api.test.mjs`';
      } else if (sim.duplicate) {
        const dupPath = path.join(tempDir, 'duplicate-reporter.mjs');
        const dupResults = Object.keys(TEST_META).map((id) => ({
          name: `${id} reporter duplicate probe`,
          kind: 'test',
          status: 'PASS',
          skip: false,
          todo: false,
          expected: null,
          actual: null,
          message: null,
        }));
        dupResults[dupResults.length - 1].name = 'T-001 reporter duplicate probe';
        const payload = JSON.stringify({ results: dupResults }) + '\n';
        fs.writeFileSync(dupPath, `export default async function* r(s){ for await (const _ of s){} yield ${JSON.stringify(payload)}; }`, 'utf-8');
        reporterModule = pathToFileURL(dupPath).href;
      } else if (sim.nonzeroExit) {
        scriptLocation = 'Simulated non-zero exit (code 2 with 0 failed tests) on `tests/api/notes.api.test.mjs`';
      }

      const testTargets = extraTestTarget ? [testTarget, extraTestTarget] : [testTarget];
      const rawCmd = `node --test --test-reporter=spec --test-reporter-destination=stdout --test-reporter=${reporterModule} --test-reporter-destination=${jsonOutPath} ${testTargets.join(' ')}`;
      commandExecuted = isSimulated ? `Simulated run: \`${rawCmd}\`` : `\`${rawCmd}\``;

      let res;
      try {
        res = spawnSync(
          process.execPath,
          [
            '--test',
            '--test-reporter=spec',
            '--test-reporter-destination=stdout',
            `--test-reporter=${reporterModule}`,
            `--test-reporter-destination=${jsonOutPath}`,
            ...testTargets,
          ],
          { cwd: fixtureDir, env: { ...process.env, API_BASE_URL: localBaseUrl }, encoding: 'utf-8' }
        );
      } catch (spawnErr) {
        runnerFailed = true;
        blockerStage = 'Runner Failure';
        blockerError = spawnErr.message || String(spawnErr);
      }

      if (res) {
        testOutput = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
        if (res.error) {
          runnerFailed = true;
          blockerStage = 'Runner Missing';
          blockerError = res.error.message || String(res.error);
        } else if (!fs.existsSync(jsonOutPath) || fs.statSync(jsonOutPath).size === 0) {
          runnerFailed = true;
          blockerStage = 'Runner Failure';
          blockerError = testOutput || `Reporter output missing or empty (exit code ${res.status})`;
        } else {
          try {
            const parsed = JSON.parse(fs.readFileSync(jsonOutPath, 'utf-8'));
            // Suite/describe entries are containers, never executed test cases.
            // normalizeRunnerResults filters them defensively and maps framework statuses.
            const normalized = normalizeRunnerResults(parsed, { framework: 'node' });
            if (normalized.length === 0) {
              runnerFailed = true;
              blockerStage = 'No Tests Collected';
              blockerError = Array.isArray(parsed?.results) && parsed.results.length > 0
                ? 'Reporter returned only suite events (0 test cases collected).'
                : 'Reporter returned empty results array (0 tests collected).';
            } else {
              indexedResults = indexRunnerResults(normalized, {
                requiredTestIds,
                knownTestIds: Object.keys(TEST_META),
              });
              if (normalized.length > EXPECTED_TEST_COUNT) {
                throw new Error(`Reporter returned ${normalized.length} test results, exceeding expected ${EXPECTED_TEST_COUNT} tests.`);
              }
              const effectiveStatus = sim.nonzeroExit ? 2 : res.status;
              const failedObserved = indexedResults.mapped.filter((r) => r.status === 'FAIL').length
                + indexedResults.unmapped.filter((r) => r.status === 'FAIL').length;
              if (effectiveStatus !== 0 && failedObserved === 0 && !runnerFailed) {
                runnerFailed = true;
                blockerStage = 'Runner Failure';
                blockerError = `Test runner exited with code ${effectiveStatus} despite 0 failed tests.\n${testOutput}`;
              }
            }
          } catch (jsonErr) {
            runnerFailed = true;
            blockerStage = 'Runner Failure';
            blockerError = `Failed to validate reporter output: ${jsonErr.message}\n${testOutput}`;
          }
        }
      }

      if (!runnerFailed) {
        const mappedStatus = new Map(indexedResults.mapped.map((r) => [r.id, r.status]));
        const hasExecuted = indexedResults.mapped.some((r) => r.status === 'PASS' || r.status === 'FAIL');
        if (!hasExecuted) {
          cleanedRecords = 'Not executed';
          uncleanedRecords = 'None';
          cleanupVerification = 'Not executed';
          cleanupFailed = false;
        } else if (simulationCleanupFailure) {
          cleanupFailed = true;
          cleanupVerification = 'FAIL';
          cleanedRecords = 'Partial cleanup (5/6 cleanup-bearing tests verified; simulated cleanup failure on T-016).';
          uncleanedRecords = 'T-016 (simulated cleanup verification failure: DELETE /api/notes/:id returned 500 after test).';
        } else {
          const cleanupIds = ['T-006', 'T-008', 'T-013', 'T-014', 'T-016', 'T-018'];
          const cleanupFailedIds = cleanupIds.filter((id) => mappedStatus.get(id) !== 'PASS');
          if (cleanupFailedIds.length === 0) {
            cleanupFailed = false;
            cleanupVerification = 'PASS';
            cleanedRecords = 'Verified HTTP 204 cleanup on all note-creating tests (`T-006`, `T-008`, `T-013`, `T-014`, `T-016`, `T-018`).';
            uncleanedRecords = 'None';
          } else {
            cleanupFailed = true;
            cleanupVerification = 'FAIL';
            cleanedRecords = `Partial cleanup (${cleanupIds.length - cleanupFailedIds.length}/${cleanupIds.length} cleanup-bearing tests passed).`;
            uncleanedRecords = `Check cleanup for: ${cleanupFailedIds.join(', ')} (in-memory store terminated with server).`;
          }
        }
      }
    }
  } finally {
    serverProc.kill('SIGTERM');
    if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

const aggregate = aggregateReport({
  requiredTestIds,
  mappedResults: indexedResults.mapped,
  unmappedResults: indexedResults.unmapped,
  endpoints: ENDPOINTS,
  uiMismatches: UI_MISMATCHES,
  runnerFailed,
  blockerStage,
  cleanupFailed,
});

const overallStatus = aggregate.overallStatus;
const blocked = aggregate.blocked;
const {
  requiredPassed,
  requiredFailed,
  requiredSkipped,
  unmappedPassed,
  unmappedFailed,
  unmappedSkipped,
  requiredExecuted,
  executedCount,
  skippedCount,
  endpointsTested,
  fullyVerified,
  epStatuses,
  missingRequiredIds,
  uiVerifiedCount,
  testResults,
  todoTestIds,
  xfailTestIds,
  xpassTestIds,
  incompleteTestIds,
  skipTestIds,
  flakyTestIds,
  unmappedTests,
  observedNote,
  flakyCount,
} = aggregate;

const finalBlockerStage = aggregate.stage;
let finalBlockerError = blockerError;
if (!runnerFailed && blocked) {
  if (finalBlockerStage === 'No Required Tests Executed') {
    finalBlockerError = '0 required in-scope tests executed (only unmapped test cases were executed).';
  } else if (finalBlockerStage === 'All Tests Skipped') {
    finalBlockerError = '0 required in-scope tests executed (all required tests were SKIP/TODO).';
  } else if (finalBlockerStage === 'No Tests Collected') {
    finalBlockerError = '0 tests collected.';
  }
}

writeInventory({ mode: 'full-run', invStatus: 'Finalized', includeCrosscheck: true, includeTestIds: true, epStatuses });

const mappedById = new Map(indexedResults.mapped.map((r) => [r.id, r]));
const failureEntries = [];
for (const [tid, status] of testResults) {
  if (status !== 'FAIL') continue;
  const entry = mappedById.get(tid);
  const meta = TEST_META[tid];
  failureEntries.push({
    tid,
    endpoint: meta.endpoint,
    expected: entry?.expected ?? 'See error message',
    actual: entry?.actual ?? 'See error message',
    source: meta.source,
    message: entry?.message || 'Test failed',
  });
}

fs.mkdirSync(reportDir, { recursive: true });
const existingReports = fs.readdirSync(reportDir)
  .map((f) => ({ f, m: f.match(/^run test \((\d+)\)\.md$/) }))
  .filter((x) => x.m)
  .map((x) => ({ file: x.f, num: Number(x.m[1]) }))
  .sort((a, b) => a.num - b.num);
const runNum = (existingReports.length ? existingReports[existingReports.length - 1].num : 0) + 1;
const previousReportInfo = existingReports.length ? existingReports[existingReports.length - 1] : null;
const reportPath = path.join(reportDir, `run test (${runNum}).md`);

function parseReportForDelta(text) {
  const failures = new Set();
  for (const m of text.matchAll(/^### (T-\d{3})\s*$/gm)) failures.add(m[1]);
  const unmapped = new Set();
  for (const m of text.matchAll(/^### Unmapped Test: `(.+)`\s*$/gm)) unmapped.add(m[1]);
  const endpoints = new Set();
  const tests = new Set();
  const matrix = text.match(/## Per-Endpoint Results Matrix\s*([\s\S]*?)(?:\n## |$)/);
  if (matrix) {
    for (const line of matrix[1].split(/\r?\n/)) {
      const ep = line.match(/^\| `(EP-\d+)` \|/);
      if (ep) endpoints.add(ep[1]);
      for (const t of line.matchAll(/T-\d{3}/g)) tests.add(t[0]);
    }
  }
  return { failures, unmapped, endpoints, tests };
}

function diffSet(current, previous) {
  return Array.from(current).filter((x) => !previous.has(x)).sort();
}

function formatDeltaList(items) {
  return items.length ? items.map((x) => `\`${safeInline(x)}\``).join(', ') : 'None';
}

const previousReportText = previousReportInfo
  ? fs.readFileSync(path.join(reportDir, previousReportInfo.file), 'utf-8')
  : null;
const previousDelta = previousReportText ? parseReportForDelta(previousReportText) : null;
const currentUnmappedNames = new Set(unmappedTests.map((u) => safeInline(u.name)));
const currentFailureIds = new Set(failureEntries.map((f) => f.tid));
const currentEndpoints = new Set(ENDPOINTS.map((e) => e.id));
const currentTests = new Set(requiredTestIds);
const regressionDelta = previousDelta
  ? {
      baseline: `run #${previousReportInfo.num}`,
      newFailures: diffSet(currentFailureIds, previousDelta.failures),
      fixedFailures: diffSet(previousDelta.failures, currentFailureIds),
      newEndpoints: diffSet(currentEndpoints, previousDelta.endpoints),
      removedEndpoints: diffSet(previousDelta.endpoints, currentEndpoints),
      newTests: diffSet(currentTests, previousDelta.tests),
      removedTests: diffSet(previousDelta.tests, currentTests),
      newUnmapped: diffSet(currentUnmappedNames, previousDelta.unmapped),
    }
  : {
      baseline: 'none (first report)',
      newFailures: Array.from(currentFailureIds).sort(),
      fixedFailures: [],
      newEndpoints: [],
      removedEndpoints: [],
      newTests: [],
      removedTests: [],
      newUnmapped: [],
    };

const pct = (n, total) => `${Math.round((n / total) * 100)}%`;
const resFor = (tid) => {
  if (overallStatus === 'BLOCKED') return 'BLOCKED';
  const s = testResults.get(tid);
  if (!s) return 'unverified';
  if (s === 'TODO') return 'SKIP (TODO)';
  if (s === 'SKIP') {
    if (xfailTestIds.has(tid)) return 'SKIP (xfail)';
    if (xpassTestIds.has(tid)) return 'SKIP (xpass)';
    if (incompleteTestIds.has(tid)) return 'SKIP (incomplete)';
    if (skipTestIds.has(tid)) return 'SKIP (explicit)';
    return 'SKIP';
  }
  return s;
};

const matrixRows = [
  `| \`EP-001\` | \`POST\` | \`/api/auth/register\` | Public | ${resFor('T-001')} | ${resFor('T-002')}/${resFor('T-021')}/${resFor('T-022')}/${resFor('T-023')} | N/A | N/A | N/A | \`409: ${resFor('T-003')}\` | \`${epStatuses['EP-001']}\` | \`T-001..T-003\`, \`T-021..T-023\` |`,
  `| \`EP-002\` | \`POST\` | \`/api/auth/login\` | Public | ${resFor('T-004')} | N/A | ${resFor('T-005')} | N/A | N/A | \`404: ${resFor('T-017')}\` | \`${epStatuses['EP-002']}\` | \`T-004..T-005\`, \`T-017\` |`,
  `| \`EP-003\` | \`GET\` | \`/api/notes\` | Bearer | ${resFor('T-006')} | N/A | ${resFor('T-007')} | N/A | N/A | \`200 isolation: ${resFor('T-018')}\` | \`${epStatuses['EP-003']}\` | \`T-006..T-007\`, \`T-018\` |`,
  `| \`EP-004\` | \`POST\` | \`/api/notes\` | Bearer | ${resFor('T-008')} | ${resFor('T-009')}/${resFor('T-010')}/${resFor('T-019')}/${resFor('T-020')}/${resFor('T-024')} | ${resFor('T-011')} | N/A | N/A | — | \`${epStatuses['EP-004']}\` | \`T-008..T-011\`, \`T-019..T-020\`, \`T-024\` |`,
  `| \`EP-005\` | \`DELETE\` | \`/api/notes/:id\` | Bearer | ${resFor('T-016')} | N/A | ${resFor('T-013')} | ${resFor('T-014')} | ${resFor('T-015')} | — | \`${epStatuses['EP-005']}\` | \`T-013..T-016\` |`,
].join('\n');

const uiRows = UI_MISMATCHES.map((u) => {
  const st = resFor(u.testId);
  const outcome = st === 'PASS' ? `PASS (Confirmed ${u.risk})` : st;
  return `| \`${u.id}\` | \`${u.testId}\` | ${u.callSite} | \`${u.risk}\` | ${outcome} |`;
}).join('\n');

const detailParts = failureEntries.map((f) => [
  `### ${safeInline(f.tid)}`,
  `- **Endpoint:** \`${safeInline(f.endpoint)}\``,
  '- **Expected:**',
  safeFence(f.expected),
  '- **Actual:**',
  safeFence(f.actual),
  `- **Source Reference:** \`${safeInline(f.source)}\``,
  '- **Raw Output (Redacted):**',
  safeFence(f.message),
].join('\n'));

for (const u of unmappedTests) {
  const lines = [
    `### Unmapped Test: \`${safeInline(u.name)}\``,
    `- **Status:** ${u.status} (not mapped to any \`T-xxx\` / \`EP-xxx\`; prevents \`PASS\`)`,
  ];
  if (u.status === 'FAIL') {
    lines.push(
      '- **Expected:**',
      safeFence(u.expected ?? 'N/A'),
      '- **Actual:**',
      safeFence(u.actual ?? 'N/A'),
      '- **Raw Output (Redacted):**',
      safeFence(u.message || 'Unmapped test failed'),
    );
  }
  detailParts.push(lines.join('\n'));
}
for (const mid of missingRequiredIds) {
  const label = todoTestIds.has(mid)
    ? 'SKIP (TODO; not executed; prevents PASS)'
    : incompleteTestIds.has(mid)
      ? 'SKIP (incomplete; not executed; prevents PASS)'
      : xfailTestIds.has(mid)
        ? 'SKIP (xfail; expected failure not accepted as PASS; prevents PASS)'
        : xpassTestIds.has(mid)
          ? 'SKIP (xpass; not accepted as PASS; prevents PASS)'
          : skipTestIds.has(mid)
            ? 'SKIP (explicit skip; not executed; prevents PASS)'
            : 'unverified (missing from runner output; prevents PASS)';
  detailParts.push(`### Missing / Non-Executed Required Test: \`${mid}\`\n- **Status:** ${label}`);
}

const failureDetails = detailParts.length === 0 ? '- None' : detailParts.join('\n\n');

const flakyParts = [];
for (const tid of flakyTestIds) {
  const entry = mappedById.get(tid);
  flakyParts.push([
    `### ${safeInline(tid)}`,
    `- **Status:** ${testResults.get(tid)} (flaky: transport/timeout retry observed; retried run never converts a FAIL to PASS silently; prevents Overall PASS)`,
    '- **Retry Details:**',
    safeFence(entry?.message || 'Flaky retry recorded'),
  ].join('\n'));
}
for (const u of unmappedTests.filter((item) => item.flags?.flaky)) {
  flakyParts.push([
    `### Unmapped Flaky Test: \`${safeInline(u.name)}\``,
    `- **Status:** ${u.status} (flaky retry observed; prevents Overall PASS)`,
  ].join('\n'));
}
const flakyDetails = flakyParts.length === 0 ? '- None' : flakyParts.join('\n\n');

const preflightIndicators = safetyPreflight.productionIndicators.length
  ? safetyPreflight.productionIndicators.join('; ')
  : 'None';
const preflightReasons = safetyPreflight.reasons.length
  ? safetyPreflight.reasons.join('; ')
  : 'None';

const report = `# bluapi Test Run Report — Run #${runNum}

## Metadata
- **Run Number:** ${runNum}
- **Timestamp:** ${formatTimestamp()}
- **Target Project:** tests/fixtures/express-sample
- **Execution Mode:** full-run
- **Scope:** Full Backend
- **Framework Detected:** Express.js
- **Base URL:** ${baseUrl}
- **Test Runner:** Node built-in test runner
- **New Test Dependencies Added:** None
- **Test Script Location:** ${scriptLocation}
- **Command Executed:** ${commandExecuted}
- **Overall Status:** ${overallStatus}

## Target Safety Preflight
- **Base URL:** ${baseUrl}
- **Host:** ${safetyPreflight.host || 'n/a'}
- **Classification:** ${safetyPreflight.isLocalOrPrivate ? 'loopback/private (allowed by default)' : 'public/non-local'}
- **Production Indicators:** ${preflightIndicators}
- **Result:** ${safetyPreflight.allowed ? 'ALLOWED' : 'BLOCKED'}
- **Reasons:** ${preflightReasons}

## Endpoint & UI Cross-Check Summary
- **Total Endpoints in Scope:** ${ENDPOINTS.length}
- **Endpoints Tested:** ${endpointsTested} (${pct(endpointsTested, ENDPOINTS.length)})
- **Fully Verified Endpoints (Contract Coverage):** ${fullyVerified} (${pct(fullyVerified, ENDPOINTS.length)})
- **UI Mismatch Verification:** ${uiVerifiedCount}/${UI_MISMATCHES.length} (${pct(uiVerifiedCount, UI_MISMATCHES.length)})
- **UI Blind-Spot Mismatches Detected:** ${UI_MISMATCHES.length}
- **Total Test Cases Executed:** ${executedCount}
- **Required Tests Executed:** ${requiredExecuted}/${requiredTestIds.length}
- **Required Tests Passed:** ${requiredPassed}/${requiredTestIds.length}
- **Passed:** ${requiredPassed}
- **Failed:** ${requiredFailed}
- **Skipped (SKIP/TODO):** ${skippedCount}
- **Unmapped Tests Passed:** ${unmappedPassed}
- **Unmapped Tests Failed:** ${unmappedFailed}
- **Unmapped Tests Skipped:** ${unmappedSkipped}
- **Flaky Tests (retried):** ${flakyCount}
- **Observed (not accepted):** ${observedNote}

## Per-Endpoint Results Matrix

| ID | Method | Path | Auth | Happy | 400/422 | 401 | 403 | 404 | Other | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|
${matrixRows}

## UI Blind-Spot Mismatch Results (\`UI-xxx -> T-xxx\`)

| Mismatch ID | Mapped Test ID | Frontend Call Site | Expected Risk | Direct API Test Outcome |
|---|---|---|---|---|
${uiRows}

## Failure & Error Details

${failureDetails}

## Flaky Tests

${flakyDetails}

## Regression Delta
- **Baseline:** ${regressionDelta.baseline}
- **New Failures:** ${formatDeltaList(regressionDelta.newFailures)}
- **Fixed Failures:** ${formatDeltaList(regressionDelta.fixedFailures)}
- **New Endpoints:** ${formatDeltaList(regressionDelta.newEndpoints)}
- **Removed Endpoints:** ${formatDeltaList(regressionDelta.removedEndpoints)}
- **New Tests:** ${formatDeltaList(regressionDelta.newTests)}
- **Removed Tests:** ${formatDeltaList(regressionDelta.removedTests)}
- **New Unmapped Tests:** ${formatDeltaList(regressionDelta.newUnmapped)}

## Data Cleanup Status
- **Cleanup Verification:** ${cleanupVerification}
- **Cleaned Records:** ${cleanedRecords}
- **Uncleaned Records (if any):** ${uncleanedRecords}

## Server / Environment Blockers (When Status is BLOCKED)
- **Stage:** ${finalBlockerStage}
- **Error Observed:**
${safeFence(finalBlockerError)}

## Raw Runner Output (Redacted)
${safeFence(testOutput)}
`;

fs.writeFileSync(reportPath, report, 'utf-8');

const artifactErrors = validateArtifacts({
  inventoryText: fs.readFileSync(inventoryPath, 'utf-8'),
  reportText: report,
  expected: {
    totalEndpoints: ENDPOINTS.length,
    totalRequired: requiredTestIds.length,
    totalUiMismatches: UI_MISMATCHES.length,
  },
});
if (artifactErrors.length > 0) {
  for (const error of artifactErrors) console.error(`[artifact] ${error}`);
  process.exit(2);
}

console.log(`Wrote report: ${reportPath} (Status: ${overallStatus}, Executed: ${executedCount}, Required: ${requiredExecuted}/${requiredTestIds.length}, Passed: ${requiredPassed}, Failed: ${requiredFailed}, Skipped: ${skippedCount}, UnmappedPassed: ${unmappedPassed}, UnmappedFailed: ${unmappedFailed})`);
if (!isSimulated && overallStatus !== 'PASS') process.exit(1);
