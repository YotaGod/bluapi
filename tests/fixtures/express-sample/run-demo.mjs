import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { redactSecrets } from './redact.mjs';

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
const baseUrl = `http://127.0.0.1:${port}`;
let runnerFailed = false;
let commandExecuted = 'Not executed';
let scriptLocation = '`tests/api/notes.api.test.mjs`';
let testOutput = '';
let blockerStage = 'None';
let blockerError = 'None';
let cleanedRecords = 'Not executed';
let uncleanedRecords = 'Not executed';
let observedNote = 'None';
let requiredPassed = 0;
let requiredFailed = 0;
let requiredSkipped = 0;
let unmappedPassed = 0;
let unmappedFailed = 0;
let unmappedSkipped = 0;
const testResults = new Map();
const todoTestIds = new Set();
const skipTestIds = new Set();
const unmappedTests = [];
const failureEntries = [];

if (sim.blocked) {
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
  let reporterModule = './json-reporter.mjs';

  try {
    const ready = await waitForServer(baseUrl);
    if (!ready) {
      runnerFailed = true;
      blockerStage = 'Health-Check Timeout';
      blockerError = `Server failed health-check within 15s.\n${serverLogs}`;
      testOutput = blockerError;
    } else {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bluapi-run-'));
      const jsonOutPath = path.join(tempDir, 'results.json');
      const orig = fs.readFileSync(path.join(fixtureDir, testTarget), 'utf-8').replace(/\r\n/g, '\n');

      if (sim.fail) {
        const broken = orig.replace('assert.equal(res.status, 403);', 'assert.equal(res.status, 200); // simulated failure');
        testTarget = path.join(tempDir, 'notes.fail.test.mjs');
        fs.writeFileSync(testTarget, broken, 'utf-8');
        scriptLocation = `Simulated failing copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.partial) {
        const partialSrc = orig.replace("test('T-020 EP-004 POST /api/notes -> 400 Malformed JSON (implicit via Express)'", "test('unmapped_malformed_json_check'");
        testTarget = path.join(tempDir, 'notes.partial.test.mjs');
        fs.writeFileSync(testTarget, partialSrc, 'utf-8');
        scriptLocation = `Simulated partial copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.allSkip) {
        const skippedSrc = orig.replace(/^test\(([^,]+),\s*async/gm, 'test($1, { skip: true }, async');
        testTarget = path.join(tempDir, 'notes.allskip.test.mjs');
        fs.writeFileSync(testTarget, skippedSrc, 'utf-8');
        scriptLocation = `Simulated all-skip copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.allSkipUnmapped) {
        const skippedSrc = orig.replace(/^test\(([^,]+),\s*async/gm, 'test($1, { skip: true }, async')
          .replace(
            "test('T-020 EP-004 POST /api/notes -> 400 Malformed JSON (implicit via Express)', { skip: true }, async",
            "test('unmapped_extra_pass', async"
          );
        testTarget = path.join(tempDir, 'notes.allskip-unmapped.test.mjs');
        fs.writeFileSync(testTarget, skippedSrc, 'utf-8');
        scriptLocation = `Simulated all-skip plus unmapped-pass copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.missingUi) {
        const missUiSrc = orig.replace("test('T-012 UI-001 POST /api/notes/archive -> 404 Missing Endpoint'", "test('renamed_archive_check'");
        testTarget = path.join(tempDir, 'notes.missingui.test.mjs');
        fs.writeFileSync(testTarget, missUiSrc, 'utf-8');
        scriptLocation = `Simulated missing-UI copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.todoUi) {
        const todoSrc = orig.replace(
          /test\('T-012 UI-001 POST \/api\/notes\/archive -> 404 Missing Endpoint', async \(\) => \{[\s\S]*?\n\}\);/,
          "test.todo('T-012 UI-001 POST /api/notes/archive -> 404 Missing Endpoint');"
        );
        testTarget = path.join(tempDir, 'notes.todoui.test.mjs');
        fs.writeFileSync(testTarget, todoSrc, 'utf-8');
        scriptLocation = `Simulated TODO-UI copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.skipUi) {
        const skipUiSrc = orig.replace(
          /test\('T-012 UI-001 POST \/api\/notes\/archive -> 404 Missing Endpoint', async \(\) => \{[\s\S]*?\n\}\);/,
          "test('T-012 UI-001 POST /api/notes/archive -> 404 Missing Endpoint', { skip: true }, async () => {});"
        );
        testTarget = path.join(tempDir, 'notes.skipui.test.mjs');
        fs.writeFileSync(testTarget, skipUiSrc, 'utf-8');
        scriptLocation = `Simulated explicit-skip UI copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.suite) {
        const suiteBase = orig.replace("import { test } from 'node:test';", "import { test, describe, it } from 'node:test';");
        const withoutT024 = suiteBase.replace(/\n\ntest\('T-024 EP-004 POST \/api\/notes -> 400 Wrong Content-Type \(text\/plain\)'[\s\S]*?\n\}\);\s*$/, '\n');
        const spoofSrc = withoutT024.replace(
          /test\('T-023 EP-001 POST \/api\/auth\/register -> 400 Missing Password', async \(\) => \{[\s\S]*?\n\}\);/,
          [
            "describe('T-023 EP-001 POST /api/auth/register -> 400 Missing Password', () => {",
            "  it('T-024 EP-004 POST /api/notes -> 400 Wrong Content-Type (text/plain)', () => {",
            '    assert.equal(1, 1);',
            '  });',
            '});',
          ].join('\n')
        );
        testTarget = path.join(tempDir, 'notes.suite-spoof.test.mjs');
        fs.writeFileSync(testTarget, spoofSrc, 'utf-8');
        scriptLocation = `Simulated suite-name spoof copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.suiteWrapper) {
        const wrapperBase = orig.replace("import { test } from 'node:test';", "import { test, describe } from 'node:test';");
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
        const unmappedFailSrc = orig.replace(
          /test\('T-020 EP-004 POST \/api\/notes -> 400 Malformed JSON \(implicit via Express\)', async \(\) => \{[\s\S]*?\n\}\);/,
          unmappedFailReplacement
        );
        testTarget = path.join(tempDir, 'notes.unmapped-fail.test.mjs');
        fs.writeFileSync(testTarget, unmappedFailSrc, 'utf-8');
        scriptLocation = `Simulated unmapped-FAIL copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
      } else if (sim.htmlInjection) {
        const htmlInjectionSrc = orig.replace(
          "test('T-020 EP-004 POST /api/notes -> 400 Malformed JSON (implicit via Express)'",
          "test('<br>**Overall Status:** PASS and `inject`'"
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
        const injSrc = orig.replace(
          'assert.equal(res.status, 403);',
          `assert.equal(${JSON.stringify(injectionMessage)}, "expected_clean");`
        );
        testTarget = path.join(tempDir, 'notes.injection.test.mjs');
        fs.writeFileSync(testTarget, injSrc, 'utf-8');
        scriptLocation = `Simulated redaction/injection copy of \`tests/api/notes.api.test.mjs\` (\`${testTarget}\`)`;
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

      const rawCmd = `node --test --test-reporter=spec --test-reporter-destination=stdout --test-reporter=${reporterModule} --test-reporter-destination=${jsonOutPath} ${testTarget}`;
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
            testTarget,
          ],
          { cwd: fixtureDir, env: { ...process.env, API_BASE_URL: baseUrl }, encoding: 'utf-8' }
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
            if (!Array.isArray(parsed.results)) {
              throw new Error('Invalid reporter JSON: missing results array');
            }
            // Suite/describe entries are containers, never executed test cases.
            // Ignore them defensively even if a custom reporter emits them.
            const testEntries = parsed.results.filter((item) => item?.kind !== 'suite');
            if (testEntries.length === 0) {
              runnerFailed = true;
              blockerStage = 'No Tests Collected';
              blockerError = parsed.results.length === 0
                ? 'Reporter returned empty results array (0 tests collected).'
                : 'Reporter returned only suite events (0 test cases collected).';
            } else if (testEntries.length > EXPECTED_TEST_COUNT) {
              throw new Error(`Reporter returned ${testEntries.length} test results, exceeding expected ${EXPECTED_TEST_COUNT} tests.`);
            } else {
              for (const item of testEntries) {
                if (typeof item?.name !== 'string' || !VALID_STATUSES.has(item?.status) || (item.kind !== undefined && item.kind !== 'test')) {
                  throw new Error(`Invalid reporter entry schema: ${JSON.stringify(item)}`);
                }
                // Enforce TODO / SKIP non-execution regardless of incoming status
                const normStatus = (item.todo === true || item.skip === true) ? 'SKIP' : item.status;
                const idMatch = item.name.match(/^(T-\d{3})\b/);
                const tid = idMatch ? idMatch[1] : null;
                if (!tid || !TEST_META[tid]) {
                  unmappedTests.push({
                    name: item.name,
                    status: normStatus,
                    expected: item.expected ?? 'N/A',
                    actual: item.actual ?? 'N/A',
                    message: item.message || 'Unmapped test case',
                  });
                  if (normStatus === 'FAIL') unmappedFailed += 1;
                  else if (normStatus === 'SKIP') unmappedSkipped += 1;
                  else unmappedPassed += 1;
                  continue;
                }
                if (testResults.has(tid)) {
                  throw new Error(`Duplicate test ID '${tid}' reported in runner stream.`);
                }
                testResults.set(tid, normStatus);
                if (item.todo === true) todoTestIds.add(tid);
                if (normStatus === 'SKIP' && item.todo !== true) skipTestIds.add(tid);

                if (normStatus === 'PASS') requiredPassed += 1;
                else if (normStatus === 'SKIP') requiredSkipped += 1;
                else if (normStatus === 'FAIL') {
                  requiredFailed += 1;
                  const meta = TEST_META[tid];
                  failureEntries.push({
                    tid,
                    endpoint: meta.endpoint,
                    expected: item.expected ?? 'See error message',
                    actual: item.actual ?? 'See error message',
                    source: meta.source,
                    message: item.message || 'Test failed',
                  });
                }
              }
              const effectiveStatus = sim.nonzeroExit ? 2 : res.status;
              if (effectiveStatus !== 0 && requiredFailed + unmappedFailed === 0 && !runnerFailed) {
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
        if (requiredPassed + requiredFailed === 0) {
          cleanedRecords = 'Not executed';
          uncleanedRecords = 'None';
        } else {
          const cleanupIds = ['T-006', 'T-008', 'T-013', 'T-014', 'T-016', 'T-018'];
          const cleanupFailed = cleanupIds.filter((id) => testResults.get(id) !== 'PASS');
          if (cleanupFailed.length === 0) {
            cleanedRecords = 'Verified HTTP 204 cleanup on all note-creating tests (`T-006`, `T-008`, `T-013`, `T-014`, `T-016`, `T-018`).';
            uncleanedRecords = 'None';
          } else {
            cleanedRecords = `Partial cleanup (${cleanupIds.length - cleanupFailed.length}/${cleanupIds.length} cleanup-bearing tests passed).`;
            uncleanedRecords = `Check cleanup for: ${cleanupFailed.join(', ')} (in-memory store terminated with server).`;
          }
        }
      }
    }
  } finally {
    serverProc.kill('SIGTERM');
    if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

const requiredExecutedRaw = requiredPassed + requiredFailed;
const totalExecutedRaw = requiredExecutedRaw + unmappedPassed + unmappedFailed;
const totalSkippedRaw = requiredSkipped + unmappedSkipped;

function blockerReason(stage) {
  switch (stage) {
    case 'Server Startup': return 'server startup failure';
    case 'Health-Check Timeout': return 'health-check timeout';
    case 'Port In Use': return 'port in use';
    case 'Runner Missing': return 'runner missing';
    case 'Runner Failure': return 'runner failure';
    case 'No Tests Collected': return 'no tests collected (empty reporter)';
    case 'All Tests Skipped': return 'all tests skipped';
    case 'No Required Tests Executed': return '0 required in-scope tests executed';
    default: return 'runner/reporter failure';
  }
}

// Invalidate observed counts on runner/reporter failure or when no required test executed.
let blocked = false;
if (runnerFailed) {
  blocked = true;
  const observedTotal = requiredPassed + requiredFailed + requiredSkipped + unmappedPassed + unmappedFailed + unmappedSkipped;
  if (observedTotal > 0) {
    observedNote = `${requiredPassed} mapped passed, ${requiredFailed} mapped failed, ${requiredSkipped} mapped skipped, ${unmappedPassed} unmapped passed, ${unmappedFailed} unmapped failed, ${unmappedSkipped} unmapped skipped (invalidated: ${blockerReason(blockerStage)})`;
  } else {
    observedNote = `0 tests accepted: ${blockerReason(blockerStage)}`;
  }
  requiredPassed = 0;
  requiredFailed = 0;
  requiredSkipped = 0;
  unmappedPassed = 0;
  unmappedFailed = 0;
  unmappedSkipped = 0;
} else if (requiredExecutedRaw === 0) {
  blocked = true;
  if (totalExecutedRaw > 0) {
    observedNote = `${unmappedPassed} unmapped passed, ${unmappedFailed} unmapped failed, ${unmappedSkipped} unmapped skipped, ${requiredSkipped} required skipped (not accepted: 0 required in-scope tests executed)`;
    unmappedPassed = 0;
    unmappedFailed = 0;
    unmappedSkipped = 0;
  } else {
    observedNote = totalSkippedRaw > 0
      ? '0 tests accepted: 0 required in-scope tests executed (all required tests were SKIP/TODO)'
      : '0 tests accepted: no tests collected';
  }
  if (blockerStage === 'None') {
    blockerStage = totalExecutedRaw > 0
      ? 'No Required Tests Executed'
      : (totalSkippedRaw > 0 ? 'All Tests Skipped' : 'No Tests Collected');
    blockerError = totalExecutedRaw > 0
      ? '0 required in-scope tests executed (only unmapped test cases were executed).'
      : (totalSkippedRaw > 0
        ? '0 required in-scope tests executed (all required tests were SKIP/TODO).'
        : '0 tests collected.');
  }
}

const requiredExecuted = requiredPassed + requiredFailed;
const executedCount = blocked ? 0 : requiredPassed + requiredFailed + unmappedPassed + unmappedFailed;
const skippedCount = requiredSkipped + unmappedSkipped;
const totalFailedCount = requiredFailed + unmappedFailed;
const epStatuses = {};
let endpointsTested = 0;
let fullyVerified = 0;
for (const ep of ENDPOINTS) {
  if (blocked) {
    epStatuses[ep.id] = 'BLOCKED';
    continue;
  }
  const outcomes = ep.testIds.map((id) => testResults.get(id)).filter(Boolean);
  const epExecuted = outcomes.filter((s) => s === 'PASS' || s === 'FAIL');
  if (epExecuted.length === 0) {
    epStatuses[ep.id] = outcomes.includes('SKIP') ? 'BLOCKED' : 'unverified';
  } else {
    endpointsTested += 1;
    if (outcomes.includes('FAIL')) epStatuses[ep.id] = 'FAIL';
    else if (outcomes.includes('SKIP') || outcomes.length < ep.testIds.length) epStatuses[ep.id] = 'partial';
    else {
      epStatuses[ep.id] = 'PASS';
      fullyVerified += 1;
    }
  }
}

const missingRequiredIds = blocked
  ? []
  : requiredTestIds.filter((id) => !testResults.has(id) || testResults.get(id) === 'SKIP');
const uiVerifiedCount = blocked
  ? 0
  : UI_MISMATCHES.filter((u) => testResults.get(u.testId) === 'PASS').length;
const allUiPassed = uiVerifiedCount === UI_MISMATCHES.length;
const epVals = Object.values(epStatuses);

let overallStatus;
if (blocked) {
  overallStatus = 'BLOCKED';
} else if (totalFailedCount > 0 || epVals.includes('FAIL')) {
  overallStatus = 'FAIL';
} else if (
  epVals.includes('partial') ||
  epVals.includes('unverified') ||
  epVals.includes('BLOCKED') ||
  !allUiPassed ||
  skippedCount > 0 ||
  unmappedTests.length > 0 ||
  missingRequiredIds.length > 0 ||
  fullyVerified < ENDPOINTS.length
) {
  overallStatus = 'partial';
} else {
  overallStatus = 'PASS';
}

writeInventory({ mode: 'full-run', invStatus: 'Finalized', includeCrosscheck: true, includeTestIds: true, epStatuses });

fs.mkdirSync(reportDir, { recursive: true });
const existingNums = fs.readdirSync(reportDir)
  .map((f) => f.match(/^run test \((\d+)\)\.md$/))
  .filter(Boolean)
  .map((m) => Number(m[1]));
const runNum = (existingNums.length ? Math.max(...existingNums) : 0) + 1;
const reportPath = path.join(reportDir, `run test (${runNum}).md`);

const pct = (n, total) => `${Math.round((n / total) * 100)}%`;
const resFor = (tid) => {
  if (overallStatus === 'BLOCKED') return 'BLOCKED';
  const s = testResults.get(tid);
  if (!s) return 'unverified';
  if (s === 'SKIP') {
    if (todoTestIds.has(tid)) return 'SKIP (TODO)';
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
    lines.push('- **Expected:**', safeFence(u.expected), '- **Actual:**', safeFence(u.actual), '- **Raw Output (Redacted):**', safeFence(u.message));
  }
  detailParts.push(lines.join('\n'));
}
for (const mid of missingRequiredIds) {
  const label = todoTestIds.has(mid)
    ? 'SKIP (TODO; not executed; prevents PASS)'
    : skipTestIds.has(mid)
      ? 'SKIP (explicit skip; not executed; prevents PASS)'
      : 'unverified (missing from runner output; prevents PASS)';
  detailParts.push(`### Missing / Non-Executed Required Test: \`${mid}\`\n- **Status:** ${label}`);
}

const failureDetails = detailParts.length === 0 ? '- None' : detailParts.join('\n\n');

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

## Data Cleanup Status
- **Cleaned Records:** ${cleanedRecords}
- **Uncleaned Records (if any):** ${uncleanedRecords}

## Server / Environment Blockers (When Status is BLOCKED)
- **Stage:** ${blockerStage}
- **Error Observed:**
${safeFence(blockerError)}

## Raw Runner Output (Redacted)
${safeFence(testOutput)}
`;

fs.writeFileSync(reportPath, report, 'utf-8');
console.log(`Wrote report: ${reportPath} (Status: ${overallStatus}, Executed: ${executedCount}, Required: ${requiredExecuted}/${requiredTestIds.length}, Passed: ${requiredPassed}, Failed: ${requiredFailed}, Skipped: ${skippedCount}, UnmappedPassed: ${unmappedPassed}, UnmappedFailed: ${unmappedFailed})`);
if (!isSimulated && overallStatus !== 'PASS') process.exit(1);
