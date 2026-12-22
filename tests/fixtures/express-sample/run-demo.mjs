import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const fixtureDir = path.resolve(import.meta.dirname);
const reportDir = path.join(fixtureDir, 'blu-result', 'bluapi', 'reports');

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
const serverProc = spawn(process.execPath, ['src/app.js'], {
  cwd: fixtureDir,
  env: { ...process.env, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let serverLogs = '';
serverProc.stdout.on('data', (d) => { serverLogs += d.toString(); });
serverProc.stderr.on('data', (d) => { serverLogs += d.toString(); });

let status = 'BLOCKED';
let testOutput = '';
let passed = 0;
let failed = 0;

try {
  const ready = await waitForServer(baseUrl);
  if (!ready) {
    status = 'BLOCKED';
    testOutput = `Server failed health-check within 15s.\n${serverLogs}`;
  } else {
    const res = spawnSync(process.execPath, ['--test', 'tests/api/notes.api.test.mjs'], {
      cwd: fixtureDir,
      env: { ...process.env, API_BASE_URL: baseUrl },
      encoding: 'utf-8',
    });
    testOutput = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
    const passMatch = testOutput.match(/pass\s+(\d+)/i);
    const failMatch = testOutput.match(/fail\s+(\d+)/i);
    passed = passMatch ? Number(passMatch[1]) : (testOutput.match(/(?:^|\n)ok \d+/g) || []).length;
    failed = failMatch ? Number(failMatch[1]) : (testOutput.match(/(?:^|\n)not ok \d+/g) || []).length;
    if (res.status === 0 && passed > 0 && failed === 0) {
      status = 'PASS';
    } else if (passed === 0 && failed === 0) {
      status = 'BLOCKED';
    } else {
      status = 'FAIL';
    }
  }
} finally {
  serverProc.kill('SIGTERM');
}

fs.mkdirSync(reportDir, { recursive: true });
const existingNums = fs.readdirSync(reportDir)
  .map((f) => f.match(/^run test \((\d+)\)\.md$/))
  .filter(Boolean)
  .map((m) => Number(m[1]));
const runNum = (existingNums.length ? Math.max(...existingNums) : 0) + 1;
const reportPath = path.join(reportDir, `run test (${runNum}).md`);

const report = `# bluapi Test Run Report — Run #${runNum}

## Metadata
- **Run Number:** ${runNum}
- **Target Project:** tests/fixtures/express-sample
- **Execution Mode:** full-run
- **Framework Detected:** Express.js
- **Base URL:** ${baseUrl}
- **Test Runner:** Node built-in test runner
- **Command Executed:** \`node --test tests/api/notes.api.test.mjs\`
- **Overall Status:** ${status}

## Endpoint & UI Cross-Check Summary
- **Total Test Cases Executed:** ${passed + failed}
- **Passed:** ${passed}
- **Failed:** ${failed}
- **Skipped:** 0

## Raw Runner Output
\`\`\`text
${testOutput}
\`\`\`
`;

fs.writeFileSync(reportPath, report, 'utf-8');
console.log(`Wrote report: ${reportPath} (Status: ${status}, Passed: ${passed}, Failed: ${failed})`);
if (status !== 'PASS') process.exit(1);
