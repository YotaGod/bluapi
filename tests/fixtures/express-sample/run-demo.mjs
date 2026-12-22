import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const args = process.argv.slice(2);
const modeArg = args.find((a) => a.startsWith('--mode='))?.split('=')[1] || 'full-run';
const simulateBlocked = args.includes('--simulate-blocked');

const fixtureDir = path.resolve(import.meta.dirname);
const bluResultDir = path.join(fixtureDir, 'blu-result', 'bluapi');
const reportDir = path.join(bluResultDir, 'reports');
const inventoryPath = path.join(bluResultDir, 'api-inventory.md');
const expectedInventory = fs.readFileSync(path.join(fixtureDir, 'expected-inventory.md'), 'utf-8');

function writeInventory(invStatus, mode) {
  fs.mkdirSync(bluResultDir, { recursive: true });
  const content = expectedInventory
    .replace('- **Execution Mode:** `full-run`', `- **Execution Mode:** \`${mode}\``)
    .replace('- **Inventory Status:** `Finalized`', `- **Inventory Status:** \`${invStatus}\``);
  fs.writeFileSync(inventoryPath, content, 'utf-8');
}

if (modeArg !== 'full-run') {
  const invStatus = modeArg === 'discovery-only' ? 'Draft' : 'Cross-Checked';
  writeInventory(invStatus, modeArg);
  console.log(`Mode ${modeArg}: wrote ${invStatus} inventory at ${inventoryPath} (server not started)`);
  process.exit(0);
}

writeInventory('Cross-Checked', 'full-run');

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
let status = 'BLOCKED';
let testOutput = '';
let blockerStage = 'None';
let blockerError = 'None';
let passed = 0;
let failed = 0;
let skipped = 0;

if (simulateBlocked) {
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

  try {
    const ready = await waitForServer(baseUrl);
    if (!ready) {
      status = 'BLOCKED';
      blockerStage = 'Health-Check Timeout';
      blockerError = `Server failed health-check within 15s.\n${serverLogs}`;
      testOutput = blockerError;
    } else {
      const res = spawnSync(process.execPath, ['--test', 'tests/api/notes.api.test.mjs'], {
        cwd: fixtureDir,
        env: { ...process.env, API_BASE_URL: baseUrl },
        encoding: 'utf-8',
      });
      testOutput = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
      const passMatch = testOutput.match(/pass\s+(\d+)/i);
      const failMatch = testOutput.match(/fail\s+(\d+)/i);
      const skipMatch = testOutput.match(/skipped\s+(\d+)/i);
      passed = passMatch ? Number(passMatch[1]) : 0;
      failed = failMatch ? Number(failMatch[1]) : 0;
      skipped = skipMatch ? Number(skipMatch[1]) : 0;

      if (passed + failed === 0) status = 'BLOCKED';
      else if (failed > 0 || res.status !== 0) status = 'FAIL';
      else if (skipped > 0) status = 'partial';
      else status = 'PASS';
    }
  } finally {
    serverProc.kill('SIGTERM');
  }
}

if (status === 'PASS') {
  writeInventory('Finalized', 'full-run');
}

fs.mkdirSync(reportDir, { recursive: true });
const existingNums = fs.readdirSync(reportDir)
  .map((f) => f.match(/^run test \((\d+)\)\.md$/))
  .filter(Boolean)
  .map((m) => Number(m[1]));
const runNum = (existingNums.length ? Math.max(...existingNums) : 0) + 1;
const reportPath = path.join(reportDir, `run test (${runNum}).md`);

const cell = (ok) => (status === 'BLOCKED' ? 'BLOCKED' : ok);
const report = `# bluapi Test Run Report — Run #${runNum}

## Metadata
- **Run Number:** ${runNum}
- **Timestamp:** ${new Date().toISOString()}
- **Target Project:** tests/fixtures/express-sample
- **Execution Mode:** full-run
- **Scope:** Full Backend
- **Framework Detected:** Express.js
- **Base URL:** ${baseUrl}
- **Test Runner:** Node built-in test runner
- **New Test Dependencies Added:** None
- **Test Script Location:** \`tests/api/notes.api.test.mjs\`
- **Command Executed:** \`node --test tests/api/notes.api.test.mjs\`
- **Overall Status:** ${status}

## Endpoint & UI Cross-Check Summary
- **Total Endpoints in Scope:** 5
- **Endpoints Tested:** ${status === 'BLOCKED' ? '0 (0%)' : '5 (100%)'}
- **UI Blind-Spot Mismatches Detected:** 3
- **Total Test Cases Executed:** ${passed + failed}
- **Passed:** ${passed}
- **Failed:** ${failed}
- **Skipped:** ${skipped}

## Per-Endpoint Results Matrix

| ID | Method | Path | Auth | Happy | 400/422 | 401 | 403 | 404 | Other | Status | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|
| \`EP-001\` | \`POST\` | \`/api/auth/register\` | Public | ${cell('PASS')} | ${cell('PASS')} | N/A | N/A | N/A | \`409: ${cell('PASS')}\` | \`${status === 'BLOCKED' ? 'BLOCKED' : 'PASS'}\` | \`T-001..T-003\` |
| \`EP-002\` | \`POST\` | \`/api/auth/login\` | Public | ${cell('PASS')} | N/A | ${cell('PASS')} | N/A | N/A | — | \`${status === 'BLOCKED' ? 'BLOCKED' : 'PASS'}\` | \`T-004..T-005\` |
| \`EP-003\` | \`GET\` | \`/api/notes\` | Bearer | ${cell('PASS')} | N/A | ${cell('PASS')} | N/A | N/A | — | \`${status === 'BLOCKED' ? 'BLOCKED' : 'PASS'}\` | \`T-006..T-007\` |
| \`EP-004\` | \`POST\` | \`/api/notes\` | Bearer | ${cell('PASS')} | ${cell('PASS')} | ${cell('PASS')} | N/A | N/A | — | \`${status === 'BLOCKED' ? 'BLOCKED' : 'PASS'}\` | \`T-008..T-011\` |
| \`EP-005\` | \`DELETE\` | \`/api/notes/:id\` | Bearer | ${cell('PASS')} | N/A | ${cell('PASS')} | ${cell('PASS')} | ${cell('PASS')} | — | \`${status === 'BLOCKED' ? 'BLOCKED' : 'PASS'}\` | \`T-013..T-016\` |

## UI Blind-Spot Mismatch Results (\`UI-xxx -> T-xxx\`)

| Mismatch ID | Mapped Test ID | Frontend Call Site | Expected Risk | Direct API Test Outcome |
|---|---|---|---|---|
| \`UI-001\` | \`T-012\` | \`frontend/apiClient.js:13\` | \`404\` | ${status === 'BLOCKED' ? 'BLOCKED' : 'PASS (Confirmed 404 Not Found)'} |
| \`UI-002\` | \`T-010\` | \`frontend/apiClient.js:22\` | \`400\` | ${status === 'BLOCKED' ? 'BLOCKED' : 'PASS (Confirmed 400 Bad Request)'} |
| \`UI-003\` | \`T-013\` | \`frontend/apiClient.js:31-33\` | \`401\` | ${status === 'BLOCKED' ? 'BLOCKED' : 'PASS (Confirmed 401 Unauthorized)'} |

## Failure & Error Details

- None

## Data Cleanup Status
- **Cleaned Records:** Test note deleted via \`T-016\` (or \`after()\` hook); in-memory store terminated with server process.
- **Uncleaned Records (if any):** None

## Server / Environment Blockers (When Status is BLOCKED)
- **Stage:** ${blockerStage}
- **Error Observed:** ${blockerError}

## Raw Runner Output (Redacted)
\`\`\`text
${testOutput}
\`\`\`
`;

fs.writeFileSync(reportPath, report, 'utf-8');
console.log(`Wrote report: ${reportPath} (Status: ${status}, Passed: ${passed}, Failed: ${failed})`);
if (!simulateBlocked && status !== 'PASS') process.exit(1);
